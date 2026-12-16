/*
  # Central House of Remedies Public Website Settings (Phase 2)

  Additive-only migration:
    - Creates `public.website_public_settings` for public display branding,
      separate product vs consultation contact numbers, and social media links.
    - Preserves existing `public.settings` (`shopping_mode`, `website_open`) without duplication.
    - Only Admins (`public.is_admin()`) can insert/update/delete.
    - Exposes a restricted read-only view `public.public_website_settings` to `anon` & `authenticated`
      that omits internal user IDs and masks disabled/empty social URLs.
*/

CREATE TABLE IF NOT EXISTS public.website_public_settings (
  id text PRIMARY KEY DEFAULT 'house-of-remedies',
  website_display_name text NOT NULL DEFAULT 'House of Remedies by Prachi Fulfagar',
  website_tagline text NOT NULL DEFAULT 'Authentic Vastu Remedies, Healing Crystals & Holistic Wellness',
  product_enquiry_phone text NOT NULL DEFAULT '+91 77700 01302',
  product_whatsapp text NOT NULL DEFAULT '+91 77700 01302',
  consultation_phone text NOT NULL DEFAULT '+91 82752 67680',
  consultation_whatsapp text NOT NULL DEFAULT '+91 82752 67680',
  public_contact_email text NOT NULL DEFAULT 'hello@houseofremedies.in',
  youtube_url text NOT NULL DEFAULT '',
  youtube_enabled boolean NOT NULL DEFAULT false,
  facebook_url text NOT NULL DEFAULT '',
  facebook_enabled boolean NOT NULL DEFAULT false,
  instagram_url text NOT NULL DEFAULT '',
  instagram_enabled boolean NOT NULL DEFAULT false,
  whatsapp_url text NOT NULL DEFAULT '',
  whatsapp_enabled boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.website_public_settings (id)
VALUES ('house-of-remedies')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.website_public_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "website_public_settings_admin_select" ON public.website_public_settings;
CREATE POLICY "website_public_settings_admin_select"
  ON public.website_public_settings FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "website_public_settings_admin_write" ON public.website_public_settings;
CREATE POLICY "website_public_settings_admin_write"
  ON public.website_public_settings FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.website_public_settings FROM anon;

CREATE OR REPLACE VIEW public.public_website_settings
WITH (security_invoker = false) AS
SELECT
  id,
  website_display_name,
  website_tagline,
  product_enquiry_phone,
  product_whatsapp,
  consultation_phone,
  consultation_whatsapp,
  public_contact_email,
  CASE WHEN youtube_enabled AND trim(youtube_url) <> '' THEN youtube_url ELSE NULL END AS youtube_url,
  (youtube_enabled AND trim(youtube_url) <> '') AS youtube_enabled,
  CASE WHEN facebook_enabled AND trim(facebook_url) <> '' THEN facebook_url ELSE NULL END AS facebook_url,
  (facebook_enabled AND trim(facebook_url) <> '') AS facebook_enabled,
  CASE WHEN instagram_enabled AND trim(instagram_url) <> '' THEN instagram_url ELSE NULL END AS instagram_url,
  (instagram_enabled AND trim(instagram_url) <> '') AS instagram_enabled,
  CASE WHEN whatsapp_enabled AND trim(whatsapp_url) <> '' THEN whatsapp_url ELSE NULL END AS whatsapp_url,
  (whatsapp_enabled AND trim(whatsapp_url) <> '') AS whatsapp_enabled,
  updated_at
FROM public.website_public_settings
WHERE id = 'house-of-remedies';

GRANT SELECT ON public.public_website_settings TO anon, authenticated;
