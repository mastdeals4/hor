/* HOR application integrity pass.
   Additive, idempotent RPCs for existing transfer, receive/return and payment
   workflows. No historical rows are rewritten and no website objects are
   touched. These functions are intentionally not applied until the configured
   HOR project can be verified with privileged access. */

CREATE OR REPLACE FUNCTION public.create_godown_transfer_atomic(
  p_transfer_number text,
  p_transfer_date date,
  p_from_godown_id uuid,
  p_from_godown_name text,
  p_to_godown_id uuid,
  p_to_godown_name text,
  p_reason text,
  p_notes text,
  p_items jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_transfer_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_qty numeric;
BEGIN
  IF NOT public.is_erp_staff() THEN
    RAISE EXCEPTION 'ERP staff authorization required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_transfer_number IS NULL OR p_from_godown_id IS NULL OR p_to_godown_id IS NULL
     OR p_from_godown_id = p_to_godown_id THEN
    RAISE EXCEPTION 'Valid distinct source and destination godowns are required';
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one transfer item is required';
  END IF;
  -- Serialize transfers involving the same godown pair (in either direction)
  -- before row-level stock locks are acquired, avoiding retry-prone deadlocks.
  PERFORM pg_advisory_xact_lock(hashtextextended(
    LEAST(p_from_godown_id::text, p_to_godown_id::text) || ':' ||
    GREATEST(p_from_godown_id::text, p_to_godown_id::text), 0));

  SELECT id INTO v_transfer_id FROM godown_transfers
    WHERE transfer_number = p_transfer_number FOR UPDATE;
  IF v_transfer_id IS NOT NULL THEN
    RETURN v_transfer_id;
  END IF;

  INSERT INTO godown_transfers(
    transfer_number, transfer_date, from_godown_id, from_godown_name,
    to_godown_id, to_godown_name, reason, notes, status, total_items
  ) VALUES (
    p_transfer_number, p_transfer_date, p_from_godown_id, p_from_godown_name,
    p_to_godown_id, p_to_godown_name, p_reason, p_notes, 'completed', jsonb_array_length(p_items)
  ) ON CONFLICT (transfer_number) DO NOTHING RETURNING id INTO v_transfer_id;
  IF v_transfer_id IS NULL THEN
    SELECT id INTO v_transfer_id FROM godown_transfers WHERE transfer_number=p_transfer_number;
    RETURN v_transfer_id;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_product_id := (v_item->>'product_id')::uuid;
    v_variant_id := NULLIF(v_item->>'variant_id', '')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    IF v_product_id IS NULL OR v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Transfer items require positive product and quantity';
    END IF;
    INSERT INTO godown_transfer_items(
      transfer_id, product_id, product_name, unit, quantity, variant_id, variant_name
    ) VALUES (
      v_transfer_id, v_product_id, coalesce(v_item->>'product_name',''),
      coalesce(v_item->>'unit','pcs'), v_qty, v_variant_id,
      NULLIF(v_item->>'variant_name','')
    );
    PERFORM public.post_stock_movement(
      v_product_id, p_from_godown_id, -v_qty, 'transfer_out',
      'godown_transfer', v_transfer_id, p_transfer_number,
      'Transfer out to ' || p_to_godown_name, v_variant_id
    );
    PERFORM public.post_stock_movement(
      v_product_id, p_to_godown_id, v_qty, 'transfer_in',
      'godown_transfer', v_transfer_id, p_transfer_number,
      'Transfer in from ' || p_from_godown_name, v_variant_id
    );
  END LOOP;
  RETURN v_transfer_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_godown_transfer_atomic(text,date,uuid,text,uuid,text,text,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_invoice_payment_atomic(
  p_payment_number text,
  p_invoice_id uuid,
  p_amount numeric,
  p_payment_mode text,
  p_payment_date date,
  p_notes text DEFAULT ''
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_existing uuid;
  v_existing_invoice uuid;
  v_existing_amount numeric;
  v_payment uuid;
  v_customer_id uuid;
  v_customer_name text;
  v_invoice_number text;
  v_customer_phone text;
  v_total numeric;
  v_paid numeric;
  v_outstanding numeric;
  v_new_paid numeric;
  v_new_outstanding numeric;
  v_status text;
  v_sales_order_id uuid;
BEGIN
  IF NOT public.is_erp_staff() THEN
    RAISE EXCEPTION 'ERP staff authorization required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_payment_number IS NULL OR p_invoice_id IS NULL OR p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment number, invoice and positive amount are required';
  END IF;

  SELECT id, invoice_id, amount INTO v_existing, v_existing_invoice, v_existing_amount
    FROM payments WHERE payment_number = p_payment_number FOR UPDATE;
  IF v_existing IS NOT NULL THEN
    IF v_existing_invoice IS DISTINCT FROM p_invoice_id OR v_existing_amount IS DISTINCT FROM p_amount THEN
      RAISE EXCEPTION 'Payment idempotency key was already used for a different payment';
    END IF;
    RETURN v_existing;
  END IF;

  SELECT customer_id, customer_name, customer_phone, total_amount, paid_amount,
         outstanding_amount, invoice_number, sales_order_id
    INTO v_customer_id, v_customer_name, v_customer_phone, v_total, v_paid,
         v_outstanding, v_invoice_number, v_sales_order_id
    FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF v_invoice_number IS NULL THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF p_amount > coalesce(v_outstanding, v_total - coalesce(v_paid,0)) THEN
    RAISE EXCEPTION 'Payment exceeds invoice outstanding amount';
  END IF;

  INSERT INTO payments(
    payment_number, invoice_id, reference_type, reference_id, customer_id,
    party_name, amount, payment_mode, payment_date, notes, payment_type
  ) VALUES (
    p_payment_number, p_invoice_id, 'invoice', p_invoice_id, v_customer_id,
    coalesce(v_customer_name,''), p_amount, p_payment_mode, p_payment_date,
    coalesce(p_notes,''), 'receipt'
  ) ON CONFLICT (payment_number) DO NOTHING RETURNING id INTO v_payment;
  IF v_payment IS NULL THEN
    SELECT id INTO v_payment FROM payments WHERE payment_number=p_payment_number;
    RETURN v_payment;
  END IF;

  v_new_paid := coalesce(v_paid,0) + p_amount;
  v_new_outstanding := greatest(0, v_total - v_new_paid);
  v_status := CASE WHEN v_new_outstanding <= 0 THEN 'paid'
                   WHEN v_new_paid > 0 THEN 'partial' ELSE 'sent' END;
  UPDATE invoices SET paid_amount=v_new_paid, outstanding_amount=v_new_outstanding,
    status=v_status, updated_at=now() WHERE id=p_invoice_id;

  INSERT INTO ledger_entries(
    customer_id, party_id, party_name, account_type, entry_type, amount,
    description, reference_type, reference_id, entry_date
  ) VALUES (
    v_customer_id, v_customer_id, coalesce(v_customer_name,''), 'customer',
    'credit', p_amount, 'Payment received — ' || coalesce(p_payment_mode,'cash'),
    'payment', v_payment, p_payment_date
  );

  IF v_status = 'paid' AND v_sales_order_id IS NOT NULL THEN
    UPDATE sales_orders SET status='closed', updated_at=now() WHERE id=v_sales_order_id;
  END IF;
  IF v_customer_id IS NOT NULL THEN
    UPDATE customers SET balance = greatest(0, coalesce(balance,0) - p_amount), updated_at=now()
      WHERE id=v_customer_id;
  END IF;
  RETURN v_payment;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_invoice_payment_atomic(text,uuid,numeric,text,date,text) TO authenticated;

CREATE TABLE IF NOT EXISTS public.hor_operation_keys (
  operation_key text PRIMARY KEY,
  operation_type text NOT NULL,
  result_id uuid,
  result_numeric numeric,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.hor_operation_keys ADD COLUMN IF NOT EXISTS result_numeric numeric;
ALTER TABLE public.hor_operation_keys ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.receive_purchase_atomic(
  p_operation_key text,
  p_entry_id uuid,
  p_entry_number text,
  p_godown_id uuid,
  p_items jsonb,
  p_previous_received numeric,
  p_total_ordered numeric
) RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_item jsonb; v_qty numeric; v_product_id uuid; v_variant_id uuid;
  v_new_total numeric; v_existing numeric; v_status text; v_current_received numeric; v_current_ordered numeric;
BEGIN
  IF NOT public.is_erp_staff() THEN RAISE EXCEPTION 'ERP staff authorization required' USING ERRCODE='insufficient_privilege'; END IF;
  IF p_operation_key IS NULL OR p_entry_id IS NULL OR p_godown_id IS NULL THEN RAISE EXCEPTION 'Receive operation requires entry, godown and key'; END IF;
  SELECT result_numeric INTO v_existing FROM hor_operation_keys WHERE operation_key=p_operation_key FOR UPDATE;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;
  SELECT coalesce(received_qty,0), coalesce((SELECT sum(quantity) FROM purchase_entry_items WHERE purchase_entry_id=p_entry_id),p_total_ordered)
    INTO v_current_received, v_current_ordered
    FROM purchase_entries WHERE id=p_entry_id FOR UPDATE;
  IF v_current_ordered IS NULL THEN RAISE EXCEPTION 'Purchase entry not found'; END IF;
  IF v_current_received + coalesce((SELECT sum((x->>'quantity')::numeric) FROM jsonb_array_elements(p_items) x),0) > v_current_ordered THEN
    RAISE EXCEPTION 'Received quantity exceeds remaining ordered quantity';
  END IF;
  INSERT INTO hor_operation_keys(operation_key,operation_type) VALUES(p_operation_key,'purchase_receive') ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM hor_operation_keys WHERE operation_key=p_operation_key AND result_numeric IS NULL) THEN
    SELECT result_numeric INTO v_existing FROM hor_operation_keys WHERE operation_key=p_operation_key;
    RETURN v_existing;
  END IF;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_product_id := (v_item->>'product_id')::uuid; v_variant_id := NULLIF(v_item->>'variant_id','')::uuid; v_qty := (v_item->>'quantity')::numeric;
    IF v_product_id IS NULL OR v_qty IS NULL OR v_qty <= 0 THEN RAISE EXCEPTION 'Receive items require positive product and quantity'; END IF;
    IF jsonb_typeof(v_item->'pieces') = 'array' AND jsonb_array_length(v_item->'pieces') > 0 THEN
      INSERT INTO product_units(product_id, weight, weight_unit, status, godown_id)
      SELECT v_product_id, (piece->>'weight')::numeric,
             coalesce(piece->>'weight_unit','g'), 'in_stock', p_godown_id
      FROM jsonb_array_elements(v_item->'pieces') piece;
      v_qty := jsonb_array_length(v_item->'pieces');
    END IF;
    PERFORM public.post_stock_movement(v_product_id,p_godown_id,v_qty,'purchase','purchase_entry',p_entry_id,p_entry_number,'Goods received '||p_entry_number,v_variant_id);
  END LOOP;
  v_new_total := v_current_received + coalesce((SELECT sum((x->>'quantity')::numeric) FROM jsonb_array_elements(p_items) x),0);
  v_status := CASE WHEN v_new_total >= v_current_ordered THEN 'Delivered' ELSE 'Partial' END;
  UPDATE purchase_entries SET received_qty=v_new_total, delivery_status=v_status, updated_at=now() WHERE id=p_entry_id;
  UPDATE hor_operation_keys SET result_numeric=v_new_total WHERE operation_key=p_operation_key;
  RETURN v_new_total;
END;
$$;

GRANT EXECUTE ON FUNCTION public.receive_purchase_atomic(text,uuid,text,uuid,jsonb,numeric,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.process_sales_return_atomic(
  p_operation_key text, p_return_id uuid, p_return_number text,
  p_return_date date, p_customer_id uuid, p_customer_name text,
  p_amount numeric, p_items jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_item jsonb; v_status text; v_product_id uuid; v_godown_id uuid; v_qty numeric; v_rows integer;
BEGIN
  IF NOT public.is_erp_staff() THEN RAISE EXCEPTION 'ERP staff authorization required' USING ERRCODE='insufficient_privilege'; END IF;
  IF EXISTS (SELECT 1 FROM sales_returns WHERE id=p_return_id AND status='processed') THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM hor_operation_keys WHERE operation_key=p_operation_key) THEN RETURN; END IF;
  INSERT INTO hor_operation_keys(operation_key,operation_type,result_id) VALUES(p_operation_key,'sales_return',p_return_id) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RETURN; END IF;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF coalesce((v_item->>'return_to_stock')::boolean,false) THEN
      v_product_id := (v_item->>'product_id')::uuid; v_godown_id := (v_item->>'godown_id')::uuid; v_qty := (v_item->>'quantity')::numeric;
      IF v_product_id IS NULL OR v_godown_id IS NULL OR v_qty IS NULL OR v_qty <= 0 THEN RAISE EXCEPTION 'Return stock lines require product, godown and positive quantity'; END IF;
      PERFORM public.post_stock_movement(v_product_id,v_godown_id,v_qty,'return','sales_return',p_return_id,p_return_number,'Return '||p_return_number,NULLIF(v_item->>'variant_id','')::uuid);
    END IF;
  END LOOP;
  INSERT INTO ledger_entries(entry_date,entry_type,account_type,party_id,party_name,reference_type,reference_id,description,amount)
    VALUES(p_return_date,'credit','customer',p_customer_id,p_customer_name,'sales_return',p_return_id,'Return '||p_return_number,p_amount);
  UPDATE sales_returns SET status='processed' WHERE id=p_return_id AND status='approved';
END;
$$;

GRANT EXECUTE ON FUNCTION public.process_sales_return_atomic(text,uuid,text,date,uuid,text,numeric,jsonb) TO authenticated;
