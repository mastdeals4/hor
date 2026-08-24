/* HOR ERP stabilization: safe, additive integrity hardening.
   No historical rows are rewritten and no business timing is changed. */

ALTER TABLE stock_movements
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES product_variants(id) ON DELETE SET NULL;

-- Physical stock RPCs are staff-only even though the SQL privilege is granted
-- to authenticated (website customers must never be able to mutate stock).
CREATE OR REPLACE FUNCTION public.post_stock_movement(
  p_product_id uuid, p_godown_id uuid, p_qty_change numeric,
  p_movement_type text, p_reference_type text DEFAULT NULL,
  p_reference_id uuid DEFAULT NULL, p_reference_number text DEFAULT NULL,
  p_notes text DEFAULT NULL, p_variant_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new_qty numeric; v_total numeric; v_variant_total numeric; v_id uuid;
BEGIN
  IF NOT public.is_erp_staff() THEN RAISE EXCEPTION 'ERP staff authorization required' USING ERRCODE='insufficient_privilege'; END IF;
  IF p_product_id IS NULL OR p_godown_id IS NULL THEN RAISE EXCEPTION 'product_id and godown_id are required'; END IF;
  IF p_qty_change = 0 THEN RAISE EXCEPTION 'stock quantity change cannot be zero'; END IF;

  SELECT id INTO v_id FROM godown_stock
   WHERE product_id=p_product_id AND godown_id=p_godown_id
     AND ((p_variant_id IS NULL AND variant_id IS NULL) OR variant_id=p_variant_id)
   FOR UPDATE;
  IF v_id IS NULL THEN
    INSERT INTO godown_stock(product_id,godown_id,variant_id,quantity,updated_at)
    VALUES(p_product_id,p_godown_id,p_variant_id,p_qty_change,now()) RETURNING id,quantity INTO v_id,v_new_qty;
  ELSE
    UPDATE godown_stock SET quantity=quantity+p_qty_change,updated_at=now()
      WHERE id=v_id RETURNING quantity INTO v_new_qty;
  END IF;
  IF v_new_qty < 0 THEN RAISE EXCEPTION 'Insufficient stock for product %, godown %, variant %',p_product_id,p_godown_id,coalesce(p_variant_id::text,'none') USING ERRCODE='check_violation'; END IF;

  INSERT INTO stock_movements(product_id,godown_id,variant_id,movement_type,quantity,reference_type,reference_id,reference_number,notes)
  VALUES(p_product_id,p_godown_id,p_variant_id,p_movement_type,abs(p_qty_change),p_reference_type,p_reference_id,p_reference_number,p_notes);

  SELECT coalesce(sum(quantity),0) INTO v_total FROM godown_stock WHERE product_id=p_product_id;
  UPDATE products SET stock_quantity=v_total,updated_at=now() WHERE id=p_product_id;
  IF p_variant_id IS NOT NULL THEN
    SELECT coalesce(sum(quantity),0) INTO v_variant_total FROM godown_stock WHERE variant_id=p_variant_id;
    UPDATE product_variants SET stock_quantity=v_variant_total,updated_at=now() WHERE id=p_variant_id;
  END IF;
END $$;

GRANT EXECUTE ON FUNCTION public.post_stock_movement(uuid,uuid,numeric,text,text,uuid,text,text,uuid) TO authenticated;

-- Reject creation of a DC that would silently skip a stockable SO line.
CREATE OR REPLACE FUNCTION public.guard_delivery_challan_godowns()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM sales_order_items soi
    WHERE soi.sales_order_id=NEW.sales_order_id
      AND soi.product_id IS NOT NULL AND soi.quantity > 0 AND soi.godown_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Every stockable delivery line requires a godown' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_delivery_challan_godowns_tg ON delivery_challans;
CREATE TRIGGER guard_delivery_challan_godowns_tg
  BEFORE INSERT ON delivery_challans FOR EACH ROW EXECUTE FUNCTION public.guard_delivery_challan_godowns();

-- Eliminate ordinary authenticated table bypass; legitimate manual entry still
-- uses the authorized RPC above. Existing SELECT policies remain unchanged.
DROP POLICY IF EXISTS "ERP staff can insert godown_stock" ON godown_stock;
DROP POLICY IF EXISTS "ERP staff can update godown_stock" ON godown_stock;
DROP POLICY IF EXISTS "ERP staff can delete godown_stock" ON godown_stock;
DROP POLICY IF EXISTS "ERP staff can insert stock_movements" ON stock_movements;
DROP POLICY IF EXISTS "ERP staff can update stock_movements" ON stock_movements;
DROP POLICY IF EXISTS "ERP staff can delete stock_movements" ON stock_movements;
