/*
  # Fix variant stock linkage and data integrity (v3)

  1. Remove duplicate 12" variant for White Stone Lingum
  2. Trim product names with trailing whitespace
  3. Redistribute godown_stock from null-variant rows to per-variant rows
*/

-- Step 1: Delete duplicate variant
DELETE FROM product_variants WHERE id = '393913c2-753c-44da-ae39-f310203bad78';

-- Step 2: Trim product names
UPDATE products SET name = trim(name) WHERE name != trim(name);

-- Step 3: Redistribute godown_stock
DO $$
DECLARE
  gs_rec RECORD;
  var_rec RECORD;
  total_var_stock NUMERIC;
  allocated NUMERIC;
  var_count INT;
  i INT;
  var_qty NUMERIC;
  gs_row_id uuid;
BEGIN
  FOR gs_rec IN
    SELECT gs.id, gs.product_id, gs.godown_id, gs.quantity
    FROM godown_stock gs
    JOIN products p ON p.id = gs.product_id
    WHERE p.product_type = 'variant' AND gs.variant_id IS NULL
  LOOP
    gs_row_id := gs_rec.id;

    SELECT COALESCE(SUM(pv.stock_quantity), 0), COUNT(*)
    INTO total_var_stock, var_count
    FROM product_variants pv
    WHERE pv.product_id = gs_rec.product_id AND pv.is_active = true;

    IF var_count = 0 THEN
      CONTINUE;
    END IF;

    allocated := 0;
    i := 0;

    FOR var_rec IN
      SELECT pv.id as variant_id, pv.stock_quantity
      FROM product_variants pv
      WHERE pv.product_id = gs_rec.product_id AND pv.is_active = true
      ORDER BY pv.name
    LOOP
      i := i + 1;

      IF i = var_count THEN
        var_qty := gs_rec.quantity - allocated;
      ELSIF total_var_stock > 0 THEN
        var_qty := ROUND(gs_rec.quantity * var_rec.stock_quantity / total_var_stock);
      ELSE
        var_qty := ROUND(gs_rec.quantity / var_count);
      END IF;

      IF var_qty < 0 THEN var_qty := 0; END IF;
      allocated := allocated + var_qty;

      IF EXISTS (
        SELECT 1 FROM godown_stock
        WHERE product_id = gs_rec.product_id
          AND godown_id = gs_rec.godown_id
          AND variant_id = var_rec.variant_id
      ) THEN
        UPDATE godown_stock
        SET quantity = var_qty, updated_at = now()
        WHERE product_id = gs_rec.product_id
          AND godown_id = gs_rec.godown_id
          AND variant_id = var_rec.variant_id;
      ELSE
        INSERT INTO godown_stock (product_id, godown_id, variant_id, quantity, updated_at)
        VALUES (gs_rec.product_id, gs_rec.godown_id, var_rec.variant_id, var_qty, now());
      END IF;
    END LOOP;

    DELETE FROM godown_stock WHERE id = gs_row_id;
  END LOOP;
END $$;
