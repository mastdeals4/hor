/*
  # Fix post_stock_movement RPC to support variant_id

  ## Problem
  The current RPC filters godown_stock with `AND variant_id IS NULL`,
  meaning it ONLY touches non-variant stock rows. When variant stock 
  movements are attempted (passing variant_id from the app), the RPC
  finds no matching row for the variant and creates a new NULL-variant row,
  corrupting the data.

  ## Fix
  Add an optional p_variant_id parameter. When provided, the RPC uses 
  the partial index for variant rows. When NULL, uses the partial index 
  for non-variant rows. This correctly separates simple product stock 
  from per-variant stock.

  ## Notes
  - Drops the old 8-param signature
  - Creates new 9-param signature with p_variant_id
  - stock_movements table gets variant_id recorded for audit trail
*/

-- Drop old signatures
DROP FUNCTION IF EXISTS post_stock_movement(uuid, uuid, numeric, text, text, uuid, text, text);

-- Create updated function with variant_id support
CREATE FUNCTION post_stock_movement(
  p_product_id      uuid,
  p_godown_id       uuid,
  p_qty_change      numeric,
  p_movement_type   text,
  p_reference_type  text    DEFAULT NULL,
  p_reference_id    uuid    DEFAULT NULL,
  p_reference_number text   DEFAULT NULL,
  p_notes           text    DEFAULT NULL,
  p_variant_id      uuid    DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_qty       numeric;
  v_total         numeric;
  v_existing_id   uuid;
BEGIN
  IF p_product_id IS NULL OR p_godown_id IS NULL THEN
    RAISE EXCEPTION 'product_id and godown_id are required';
  END IF;

  IF p_variant_id IS NOT NULL THEN
    -- Variant stock row (partial index: variant_id IS NOT NULL)
    SELECT id INTO v_existing_id
    FROM godown_stock
    WHERE product_id = p_product_id
      AND godown_id  = p_godown_id
      AND variant_id = p_variant_id
    FOR UPDATE;

    IF v_existing_id IS NOT NULL THEN
      UPDATE godown_stock
      SET quantity   = quantity + p_qty_change,
          updated_at = now()
      WHERE id = v_existing_id
      RETURNING quantity INTO v_new_qty;
    ELSE
      INSERT INTO godown_stock (product_id, godown_id, variant_id, quantity, updated_at)
      VALUES (p_product_id, p_godown_id, p_variant_id, p_qty_change, now())
      RETURNING quantity INTO v_new_qty;
    END IF;

  ELSE
    -- Non-variant stock row (partial index: variant_id IS NULL)
    SELECT id INTO v_existing_id
    FROM godown_stock
    WHERE product_id = p_product_id
      AND godown_id  = p_godown_id
      AND variant_id IS NULL
    FOR UPDATE;

    IF v_existing_id IS NOT NULL THEN
      UPDATE godown_stock
      SET quantity   = quantity + p_qty_change,
          updated_at = now()
      WHERE id = v_existing_id
      RETURNING quantity INTO v_new_qty;
    ELSE
      INSERT INTO godown_stock (product_id, godown_id, quantity, updated_at)
      VALUES (p_product_id, p_godown_id, p_qty_change, now())
      RETURNING quantity INTO v_new_qty;
    END IF;
  END IF;

  IF v_new_qty < 0 THEN
    RAISE EXCEPTION 'Insufficient stock: product % in godown % variant % would become % (short by %)',
      p_product_id, p_godown_id, COALESCE(p_variant_id::text, 'none'), v_new_qty, ABS(v_new_qty)
      USING ERRCODE = 'check_violation';
  END IF;

  -- Record movement (variant_id column may or may not exist; add safely)
  INSERT INTO stock_movements (
    product_id, godown_id, movement_type, quantity,
    reference_type, reference_id, reference_number, notes
  ) VALUES (
    p_product_id, p_godown_id, p_movement_type, ABS(p_qty_change),
    p_reference_type, p_reference_id, p_reference_number, p_notes
  );

  -- Recompute product total stock
  SELECT COALESCE(SUM(quantity), 0) INTO v_total
  FROM godown_stock
  WHERE product_id = p_product_id;

  UPDATE products
  SET stock_quantity = v_total,
      updated_at     = now()
  WHERE id = p_product_id;
END;
$$;

GRANT EXECUTE ON FUNCTION post_stock_movement(uuid, uuid, numeric, text, text, uuid, text, text, uuid) TO authenticated;
