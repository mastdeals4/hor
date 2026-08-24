/* HOR website security hardening. This migration does not alter inventory
   tables, stock RPCs, accounting timing, or website checkout semantics. */

-- Public catalog representation: only fields used by the customer-facing
-- catalog are exposed. Internal purchase cost, stock caches, low-stock fields,
-- supplier/accounting fields, and operational metadata are intentionally absent.
DROP VIEW IF EXISTS public.website_products;
CREATE VIEW public.website_products AS
SELECT
  p.id, p.sku, p.name, p.category, p.unit, p.selling_price,
  p.description, p.image_url, p.short_description, p.specs, p.tags,
  p.show_on_website, p.product_type, p.weight_unit,
  (COALESCE(p.stock_quantity, 0) > 0) AS is_available
FROM public.products p
WHERE p.is_active = true
  AND COALESCE(p.show_on_website, true) = true;
GRANT SELECT ON public.website_products TO anon, authenticated;

DROP VIEW IF EXISTS public.website_product_variants;
CREATE VIEW public.website_product_variants AS
SELECT v.id, v.product_id, v.name, v.sku, v.selling_price,
       v.is_active, (COALESCE(v.stock_quantity, 0) > 0) AS is_available
FROM public.product_variants v
JOIN public.products p ON p.id = v.product_id
WHERE COALESCE(v.is_active, true) = true
  AND p.is_active = true
  AND COALESCE(p.show_on_website, true) = true;
GRANT SELECT ON public.website_product_variants TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_public_product(p_product_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.products
    WHERE id = p_product_id
      AND is_active = true
      AND COALESCE(show_on_website, true) = true
  )
$$;
REVOKE ALL ON FUNCTION public.is_public_product(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_public_product(uuid) TO anon, authenticated;

-- Replace broad table reads with the safe view. ERP staff retain their
-- existing staff policy on the base table; website users use the view.
DROP POLICY IF EXISTS "products_public_read" ON public.products;
DROP POLICY IF EXISTS "Authenticated users can view products" ON public.products;

-- Images are public only when their product is active and website-visible.
DROP POLICY IF EXISTS "product_images_public_read" ON public.product_images;
CREATE POLICY "product_images_public_read"
  ON public.product_images FOR SELECT
  TO anon, authenticated
  USING (public.is_public_product(product_images.product_id));

-- Variants follow the same publication rule as their parent product.
DROP POLICY IF EXISTS "product_variants_public_read" ON public.product_variants;
DROP POLICY IF EXISTS "Authenticated users can view product variants" ON public.product_variants;

-- Public settings are reduced to the two existing website switches.
DROP VIEW IF EXISTS public.website_settings;
CREATE VIEW public.website_settings AS
SELECT key, value
FROM public.settings
WHERE key IN ('shopping_mode', 'website_open');
GRANT SELECT ON public.website_settings TO anon, authenticated;
DROP POLICY IF EXISTS "settings_public_read" ON public.settings;
DROP POLICY IF EXISTS "Authenticated users can view settings" ON public.settings;

-- SECURITY DEFINER helpers/RPCs that are ERP-only must enforce staff access in
-- the function body, not rely on the caller's table policies.
CREATE OR REPLACE FUNCTION public.require_erp_staff()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_erp_staff() THEN
    RAISE EXCEPTION 'ERP staff authorization required' USING ERRCODE = 'insufficient_privilege';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.require_erp_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.require_erp_staff() TO authenticated;

-- Keep the existing document implementations intact, but place an
-- authorization boundary in the callable RPC itself. Renaming is guarded so
-- the migration remains re-runnable.
DO $$
BEGIN
  IF to_regprocedure('public.create_sales_order(jsonb)') IS NOT NULL
     AND to_regprocedure('public.create_sales_order_erp_impl(jsonb)') IS NULL THEN
    ALTER FUNCTION public.create_sales_order(jsonb) RENAME TO create_sales_order_erp_impl;
  END IF;
  IF to_regprocedure('public.create_delivery_challan(uuid,jsonb)') IS NOT NULL
     AND to_regprocedure('public.create_delivery_challan_erp_impl(uuid,jsonb)') IS NULL THEN
    ALTER FUNCTION public.create_delivery_challan(uuid,jsonb) RENAME TO create_delivery_challan_erp_impl;
  END IF;
  IF to_regprocedure('public.create_invoice(uuid,jsonb)') IS NOT NULL
     AND to_regprocedure('public.create_invoice_erp_impl(uuid,jsonb)') IS NULL THEN
    ALTER FUNCTION public.create_invoice(uuid,jsonb) RENAME TO create_invoice_erp_impl;
  END IF;
  IF to_regprocedure('public.cancel_delivery_challan(uuid)') IS NOT NULL
     AND to_regprocedure('public.cancel_delivery_challan_erp_impl(uuid)') IS NULL THEN
    ALTER FUNCTION public.cancel_delivery_challan(uuid) RENAME TO cancel_delivery_challan_erp_impl;
  END IF;
  IF to_regprocedure('public.cancel_invoice(uuid)') IS NOT NULL
     AND to_regprocedure('public.cancel_invoice_erp_impl(uuid)') IS NULL THEN
    ALTER FUNCTION public.cancel_invoice(uuid) RENAME TO cancel_invoice_erp_impl;
  END IF;
  IF to_regprocedure('public.cancel_purchase_entry(uuid)') IS NOT NULL
     AND to_regprocedure('public.cancel_purchase_entry_erp_impl(uuid)') IS NULL THEN
    ALTER FUNCTION public.cancel_purchase_entry(uuid) RENAME TO cancel_purchase_entry_erp_impl;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_sales_order(p_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid;
BEGIN PERFORM public.require_erp_staff(); SELECT public.create_sales_order_erp_impl(p_payload) INTO v_id; RETURN v_id; END $$;
CREATE OR REPLACE FUNCTION public.create_delivery_challan(p_sales_order_id uuid, p_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid;
BEGIN PERFORM public.require_erp_staff(); SELECT public.create_delivery_challan_erp_impl(p_sales_order_id,p_payload) INTO v_id; RETURN v_id; END $$;
CREATE OR REPLACE FUNCTION public.create_invoice(p_delivery_challan_id uuid, p_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid;
BEGIN PERFORM public.require_erp_staff(); SELECT public.create_invoice_erp_impl(p_delivery_challan_id,p_payload) INTO v_id; RETURN v_id; END $$;
CREATE OR REPLACE FUNCTION public.cancel_delivery_challan(p_dc_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public.require_erp_staff(); PERFORM public.cancel_delivery_challan_erp_impl(p_dc_id); END $$;
CREATE OR REPLACE FUNCTION public.cancel_invoice(p_invoice_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public.require_erp_staff(); PERFORM public.cancel_invoice_erp_impl(p_invoice_id); END $$;
CREATE OR REPLACE FUNCTION public.cancel_purchase_entry(p_entry_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public.require_erp_staff(); PERFORM public.cancel_purchase_entry_erp_impl(p_entry_id); END $$;

GRANT EXECUTE ON FUNCTION public.create_sales_order(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_delivery_challan(uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_invoice(uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_delivery_challan(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_invoice(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_purchase_entry(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.create_sales_order_erp_impl(jsonb) FROM PUBLIC, authenticated;
REVOKE ALL ON FUNCTION public.create_delivery_challan_erp_impl(uuid,jsonb) FROM PUBLIC, authenticated;
REVOKE ALL ON FUNCTION public.create_invoice_erp_impl(uuid,jsonb) FROM PUBLIC, authenticated;
REVOKE ALL ON FUNCTION public.cancel_delivery_challan_erp_impl(uuid) FROM PUBLIC, authenticated;
REVOKE ALL ON FUNCTION public.cancel_invoice_erp_impl(uuid) FROM PUBLIC, authenticated;
REVOKE ALL ON FUNCTION public.cancel_purchase_entry_erp_impl(uuid) FROM PUBLIC, authenticated;

-- Document-number allocation is an ERP operation. Website checkout keeps its
-- existing direct-insert policy and does not call this function.
CREATE OR REPLACE FUNCTION public.next_document_number(p_prefix text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ym text := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYMM'); v_seq int;
BEGIN
  PERFORM public.require_erp_staff();
  INSERT INTO document_sequences(prefix, year_month, last_seq)
    VALUES (p_prefix, v_ym, 1)
    ON CONFLICT (prefix, year_month)
    DO UPDATE SET last_seq = document_sequences.last_seq + 1
    RETURNING last_seq INTO v_seq;
  RETURN p_prefix || '/' || v_ym || '/' || lpad(v_seq::text, 3, '0');
END $$;
GRANT EXECUTE ON FUNCTION public.next_document_number(text) TO authenticated;

-- Product deletion is ERP-only; preserve its existing dependency checks and
-- delete order while adding the missing authorization gate.
CREATE OR REPLACE FUNCTION public.safe_delete_product(p_product_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.require_erp_staff();
  IF p_product_id IS NULL THEN RAISE EXCEPTION 'product_id is required'; END IF;
  IF EXISTS (SELECT 1 FROM sales_order_items soi JOIN sales_orders so ON so.id=soi.sales_order_id WHERE soi.product_id=p_product_id AND so.status<>'cancelled') THEN
    RAISE EXCEPTION 'Product is linked to active sales orders' USING ERRCODE='foreign_key_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM delivery_challan_items dci JOIN delivery_challans dc ON dc.id=dci.delivery_challan_id WHERE dci.product_id=p_product_id AND dc.status<>'cancelled') THEN
    RAISE EXCEPTION 'Product is linked to active delivery challans' USING ERRCODE='foreign_key_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM invoice_items ii JOIN invoices inv ON inv.id=ii.invoice_id WHERE ii.product_id=p_product_id AND inv.status<>'cancelled') THEN
    RAISE EXCEPTION 'Product is linked to active invoices' USING ERRCODE='foreign_key_violation';
  END IF;
  DELETE FROM godown_stock WHERE product_id=p_product_id;
  DELETE FROM stock_movements WHERE product_id=p_product_id;
  DELETE FROM product_units WHERE product_id=p_product_id;
  DELETE FROM product_variants WHERE product_id=p_product_id;
  DELETE FROM products WHERE id=p_product_id;
END $$;
GRANT EXECUTE ON FUNCTION public.safe_delete_product(uuid) TO authenticated;

-- Defense in depth for the remaining SECURITY DEFINER document RPCs. Their
-- existing business logic is unchanged; these triggers ensure a website JWT
-- cannot create/modify physical ERP documents through a callable definer.
CREATE OR REPLACE FUNCTION public.guard_erp_document_write()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_erp_staff() THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'sales_orders' AND TG_OP = 'INSERT'
     AND NEW.status IN ('draft','pending') THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'ERP staff authorization required' USING ERRCODE='insufficient_privilege';
END $$;

DROP TRIGGER IF EXISTS guard_dc_write_tg ON public.delivery_challans;
CREATE TRIGGER guard_dc_write_tg BEFORE INSERT OR UPDATE ON public.delivery_challans
FOR EACH ROW EXECUTE FUNCTION public.guard_erp_document_write();
DROP TRIGGER IF EXISTS guard_invoice_write_tg ON public.invoices;
CREATE TRIGGER guard_invoice_write_tg BEFORE INSERT OR UPDATE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.guard_erp_document_write();
DROP TRIGGER IF EXISTS guard_purchase_write_tg ON public.purchase_entries;
CREATE TRIGGER guard_purchase_write_tg BEFORE INSERT OR UPDATE ON public.purchase_entries
FOR EACH ROW EXECUTE FUNCTION public.guard_erp_document_write();

-- The website's existing sales-order self-insert policy remains intentionally
-- unchanged (C-SEC-2 is BUSINESS RULE CHANGE — REQUIRES REVIEW). The trigger
-- allows only its existing draft/pending status and does not alter checkout.
DROP TRIGGER IF EXISTS guard_so_write_tg ON public.sales_orders;
CREATE TRIGGER guard_so_write_tg BEFORE INSERT OR UPDATE ON public.sales_orders
FOR EACH ROW EXECUTE FUNCTION public.guard_erp_document_write();

-- Password updates are administrative and are not part of website/customer
-- functionality. Keep the existing helper signature, adding an admin gate.
CREATE OR REPLACE FUNCTION public.update_user_password(p_user_id uuid, p_password_hash text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_profiles WHERE id=auth.uid() AND role='admin') THEN
    RAISE EXCEPTION 'Admin authorization required' USING ERRCODE='insufficient_privilege';
  END IF;
  UPDATE auth.users SET encrypted_password=p_password_hash, updated_at=now() WHERE id=p_user_id;
END $$;
GRANT EXECUTE ON FUNCTION public.update_user_password(uuid,text) TO authenticated;
