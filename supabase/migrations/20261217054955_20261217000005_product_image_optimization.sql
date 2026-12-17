/*
# Product image optimization tracking table

1. Plain-English explanation
   Adds a bookkeeping table that powers the admin "Image Optimization" workflow
   for product images stored in the `product-images` storage bucket. One row is
   created per stored image file. The row records the original file (size,
   type, dimensions), the optimized replacement file generated from it, and the
   workflow state (awaiting optimization, optimized, live references switched,
   skipped, or failed). It lets the admin preview savings, resume interrupted
   batches, roll back a switch, and only afterwards delete the preserved
   originals to reclaim storage.

2. New Tables
   - `product_image_optimizations`
     - `id` (uuid, primary key, default gen_random_uuid())
     - `source_path` (text, not null, unique) — object path inside the
       `product-images` bucket, e.g. `products/<id>_<ts>.png`
     - `source_url` (text, not null) — original public URL still referenced by
       `products.image_url` / `product_images.url` (used for rollback)
     - `product_id` (uuid, nullable) — product the image is associated with,
       resolved at scan time (null for unreferenced/orphan files)
     - `context` (text) — 'primary' (products.image_url), 'gallery'
       (product_images row) or 'orphan' (stored but not referenced)
     - `source_size_bytes` (bigint) — original file size in bytes
     - `source_mimetype` (text) — original MIME type
     - `source_width` / `source_height` (integer, nullable) — original pixel
       dimensions, filled during analysis
     - `optimized_path` (text, nullable) — bucket path of the generated
       WebP detail image (max 1200px)
     - `thumb_path` (text, nullable) — bucket path of the generated WebP
       thumbnail (max 480px) for catalogue grids
     - `optimized_size_bytes` / `thumb_size_bytes` (bigint, nullable)
     - `optimized_width` / `optimized_height` (integer, nullable)
     - `status` (text, not null, default 'pending') — one of 'pending',
       'analyzed', 'optimized', 'switched', 'skipped', 'failed'
     - `skip_reason` (text, nullable) — why a row was skipped
     - `error` (text, nullable) — last failure message for 'failed' rows
     - `attempts` (integer, not null, default 0) — optimization attempts made
     - `original_path` (text, nullable) — where the preserved original lives
       after a switch (moved under `_originals/`), null once cleaned up
     - `original_preserved` (boolean, not null, default true) — false only
       after the admin explicitly approves original cleanup
     - `scanned_at`, `optimized_at`, `switched_at`, `updated_at` (timestamptz)

3. Security
   - RLS enabled on `product_image_optimizations`.
   - All four CRUD policies restricted `TO authenticated` with
     `public.is_admin()` — only admins can read or manage the workflow state
     from the browser; the anon role gets nothing.
   - `service_role` granted full access (bypasses RLS but still needs grants).
   - Storage bucket policies are untouched; image files themselves remain
     governed by the existing `product-images` bucket policies.

4. Important notes
   - No product data (names, prices, stock, ordering, relationships) is touched
     by this migration; the table only observes and records optimization state.
*/

CREATE TABLE IF NOT EXISTS public.product_image_optimizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_path text NOT NULL UNIQUE,
  source_url text NOT NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  context text NOT NULL DEFAULT 'orphan',
  source_size_bytes bigint,
  source_mimetype text,
  source_width integer,
  source_height integer,
  optimized_path text,
  thumb_path text,
  optimized_size_bytes bigint,
  thumb_size_bytes bigint,
  optimized_width integer,
  optimized_height integer,
  status text NOT NULL DEFAULT 'pending',
  skip_reason text,
  error text,
  attempts integer NOT NULL DEFAULT 0,
  original_path text,
  original_preserved boolean NOT NULL DEFAULT true,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  optimized_at timestamptz,
  switched_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_image_optimizations_status
  ON public.product_image_optimizations (status);

ALTER TABLE public.product_image_optimizations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.product_image_optimizations FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_image_optimizations TO authenticated;
GRANT ALL ON public.product_image_optimizations TO service_role;

DROP POLICY IF EXISTS "Admins can view image optimizations" ON public.product_image_optimizations;
DROP POLICY IF EXISTS "Admins can insert image optimizations" ON public.product_image_optimizations;
DROP POLICY IF EXISTS "Admins can update image optimizations" ON public.product_image_optimizations;
DROP POLICY IF EXISTS "Admins can delete image optimizations" ON public.product_image_optimizations;

CREATE POLICY "Admins can view image optimizations"
ON public.product_image_optimizations FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "Admins can insert image optimizations"
ON public.product_image_optimizations FOR INSERT
TO authenticated
WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update image optimizations"
ON public.product_image_optimizations FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete image optimizations"
ON public.product_image_optimizations FOR DELETE
TO authenticated
USING (public.is_admin());
