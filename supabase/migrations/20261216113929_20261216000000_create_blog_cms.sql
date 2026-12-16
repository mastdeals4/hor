/*
  # Central Content Management & Blog System (Phase 2)

  One central HOR App Supabase database serving two independent public websites:
    1. House of Remedies (`house-of-remedies`, `houseofremedies.in`)
    2. Prachi Ful Fagar (`prachi-ful-fagar`, `prachifulfagar.com`)

  Additive-only migration:
    - Does NOT modify any existing ERP tables, stock RPCs, finance logic, or ERP RLS policies.
    - Adds `public.blog_permissions` for granular per-user, per-website permissions.
    - Adds `public.has_blog_permission(text, uuid)` and `public.can_manage_blog()`.
    - Adds `content_sites`, `blog_posts`, `blog_slug_redirects`, `blog_post_revisions`.
    - Adds site-isolated public read-only views (`public_blog_hor`, `public_blog_prachi`,
      `public_blog_redirects_hor`, `public_blog_redirects_prachi`).
    - Adds `blog-images` storage bucket with authorized editor write policies and public read.
*/

-- ─────────────────────────────────────────────────────
-- 1. Destination Websites (`content_sites`)
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.content_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  domain text NOT NULL UNIQUE,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.content_sites (name, slug, domain, description, is_active)
VALUES
  ('House of Remedies', 'house-of-remedies', 'houseofremedies.in', 'House of Remedies official store & remedies blog', true),
  ('Prachi Ful Fagar', 'prachi-ful-fagar', 'prachifulfagar.com', 'Prachi Ful Fagar Vastu, Palmistry & Astrology insights', true)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  domain = EXCLUDED.domain,
  is_active = EXCLUDED.is_active;

-- ─────────────────────────────────────────────────────
-- 2. Granular Blog Permissions (`blog_permissions`)
--    - Admin retains full access automatically.
--    - No other role receives Blog permissions unless explicitly granted here.
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.blog_permissions (
  user_id uuid PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  can_view_dashboard boolean NOT NULL DEFAULT false,
  can_create_articles boolean NOT NULL DEFAULT false,
  can_edit_own_articles boolean NOT NULL DEFAULT false,
  can_edit_all_articles boolean NOT NULL DEFAULT false,
  can_publish_articles boolean NOT NULL DEFAULT false,
  can_unpublish_articles boolean NOT NULL DEFAULT false,
  can_delete_articles boolean NOT NULL DEFAULT false,
  can_restore_revisions boolean NOT NULL DEFAULT false,
  can_manage_seo boolean NOT NULL DEFAULT false,
  can_manage_site_settings boolean NOT NULL DEFAULT false,
  can_manage_permissions boolean NOT NULL DEFAULT false,
  allowed_site_slugs text[] NOT NULL DEFAULT '{}'::text[],
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.has_blog_permission(p_perm text, p_site_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_perms public.blog_permissions%ROWTYPE;
  v_site_slug text;
  v_allowed boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  SELECT role INTO v_role FROM public.user_profiles WHERE id = auth.uid();
  IF v_role = 'admin' THEN
    RETURN true;
  END IF;

  IF v_role IS NULL OR v_role IN ('accountant', 'office_staff', 'user') THEN
    RETURN false;
  END IF;

  SELECT * INTO v_perms FROM public.blog_permissions WHERE user_id = auth.uid();
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF p_site_id IS NOT NULL THEN
    SELECT slug INTO v_site_slug FROM public.content_sites WHERE id = p_site_id;
    IF v_site_slug IS NULL OR NOT (v_site_slug = ANY(v_perms.allowed_site_slugs)) THEN
      RETURN false;
    END IF;
  END IF;

  CASE p_perm
    WHEN 'view_dashboard'       THEN v_allowed := v_perms.can_view_dashboard;
    WHEN 'create_articles'      THEN v_allowed := v_perms.can_create_articles;
    WHEN 'edit_own_articles'    THEN v_allowed := v_perms.can_edit_own_articles;
    WHEN 'edit_all_articles'    THEN v_allowed := v_perms.can_edit_all_articles;
    WHEN 'publish_articles'     THEN v_allowed := v_perms.can_publish_articles;
    WHEN 'unpublish_articles'   THEN v_allowed := v_perms.can_unpublish_articles;
    WHEN 'delete_articles'      THEN v_allowed := v_perms.can_delete_articles;
    WHEN 'restore_revisions'    THEN v_allowed := v_perms.can_restore_revisions;
    WHEN 'manage_seo'           THEN v_allowed := v_perms.can_manage_seo;
    WHEN 'manage_site_settings' THEN v_allowed := v_perms.can_manage_site_settings;
    WHEN 'manage_permissions'   THEN v_allowed := v_perms.can_manage_permissions;
    ELSE v_allowed := false;
  END CASE;

  RETURN COALESCE(v_allowed, false);
END;
$$;

GRANT EXECUTE ON FUNCTION public.has_blog_permission(text, uuid) TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.can_manage_blog()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_blog_permission('view_dashboard', NULL)
      OR public.has_blog_permission('create_articles', NULL)
      OR public.has_blog_permission('edit_own_articles', NULL)
      OR public.has_blog_permission('edit_all_articles', NULL)
$$;

GRANT EXECUTE ON FUNCTION public.can_manage_blog() TO authenticated, anon;

-- ─────────────────────────────────────────────────────
-- 3. Blog Posts (`blog_posts`)
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.blog_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.content_sites(id) ON DELETE RESTRICT,
  title text NOT NULL,
  slug text NOT NULL,
  excerpt text NOT NULL DEFAULT '',
  cover_image_url text,
  cover_image_alt text,
  content_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  content_html text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  tags text[] NOT NULL DEFAULT '{}'::text[],
  author_name text NOT NULL DEFAULT 'Prachi Fulfagar',
  author_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  seo_title text,
  meta_description text,
  focus_keywords text[] NOT NULL DEFAULT '{}'::text[],
  canonical_url text,
  og_title text,
  og_description text,
  og_image_url text,
  reading_time_minutes integer NOT NULL DEFAULT 1,
  faq_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  schema_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'scheduled', 'archived')),
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  scheduled_at timestamptz,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blog_posts_site_slug_unique UNIQUE (site_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_site_id ON public.blog_posts (site_id);
CREATE INDEX IF NOT EXISTS idx_blog_posts_status ON public.blog_posts (status);
CREATE INDEX IF NOT EXISTS idx_blog_posts_published_at ON public.blog_posts (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_blog_posts_category ON public.blog_posts (category);
CREATE INDEX IF NOT EXISTS idx_blog_posts_site_published ON public.blog_posts (site_id, is_published, published_at DESC);

-- ─────────────────────────────────────────────────────
-- 4. Slug Redirects (`blog_slug_redirects`)
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.blog_slug_redirects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.content_sites(id) ON DELETE CASCADE,
  old_slug text NOT NULL,
  post_id uuid NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blog_slug_redirects_site_old_slug_unique UNIQUE (site_id, old_slug)
);

CREATE INDEX IF NOT EXISTS idx_blog_slug_redirects_post_id ON public.blog_slug_redirects (post_id);

-- ─────────────────────────────────────────────────────
-- 5. Revisions (`blog_post_revisions`)
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.blog_post_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE,
  revision_number integer NOT NULL,
  title text NOT NULL,
  slug text NOT NULL DEFAULT '',
  excerpt text NOT NULL DEFAULT '',
  content_json jsonb NOT NULL,
  content_html text NOT NULL,
  seo_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  changed_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  changed_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blog_post_revisions_unique UNIQUE (post_id, revision_number)
);

CREATE INDEX IF NOT EXISTS idx_blog_post_revisions_post_id ON public.blog_post_revisions (post_id, revision_number DESC);

-- ─────────────────────────────────────────────────────
-- 6. Triggers: timestamps, publish state, & slug redirects
-- ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.blog_posts_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.slug := lower(trim(NEW.slug));
  NEW.is_published := (NEW.status = 'published');

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    IF OLD.status = 'published' AND NEW.status <> 'published'
       AND NOT public.has_blog_permission('unpublish_articles', NEW.site_id) THEN
      RAISE EXCEPTION 'Permission denied: unpublish_articles permission required';
    END IF;
  END IF;

  IF NEW.status = 'published' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.published_at := COALESCE(NEW.published_at, now());
    ELSE
      NEW.published_at := COALESCE(OLD.published_at, NEW.published_at, now());
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.published_at IS NOT NULL AND NEW.published_at IS NULL THEN
    NEW.published_at := OLD.published_at;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_blog_posts_before_write ON public.blog_posts;
CREATE TRIGGER trg_blog_posts_before_write
  BEFORE INSERT OR UPDATE ON public.blog_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.blog_posts_before_write();

CREATE OR REPLACE FUNCTION public.blog_posts_after_update_redirect()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (OLD.is_published = true OR OLD.published_at IS NOT NULL)
     AND NEW.slug IS DISTINCT FROM OLD.slug THEN
    INSERT INTO public.blog_slug_redirects (site_id, old_slug, post_id)
    VALUES (OLD.site_id, OLD.slug, OLD.id)
    ON CONFLICT (site_id, old_slug)
    DO UPDATE SET post_id = EXCLUDED.post_id;
  END IF;

  DELETE FROM public.blog_slug_redirects
  WHERE site_id = NEW.site_id
    AND old_slug = NEW.slug
    AND post_id = NEW.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_blog_posts_after_update_redirect ON public.blog_posts;
CREATE TRIGGER trg_blog_posts_after_update_redirect
  AFTER UPDATE ON public.blog_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.blog_posts_after_update_redirect();

-- ─────────────────────────────────────────────────────
-- 7. Row Level Security (Granular & Enforced in Backend)
-- ─────────────────────────────────────────────────────
ALTER TABLE public.blog_permissions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_sites       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_slug_redirects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_post_revisions ENABLE ROW LEVEL SECURITY;

-- blog_permissions: users can read own row; admin or manage_permissions can manage
DROP POLICY IF EXISTS "blog_permissions_read" ON public.blog_permissions;
CREATE POLICY "blog_permissions_read"
  ON public.blog_permissions FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_admin()
    OR public.has_blog_permission('manage_permissions', NULL)
  );

DROP POLICY IF EXISTS "blog_permissions_manage" ON public.blog_permissions;
CREATE POLICY "blog_permissions_manage"
  ON public.blog_permissions FOR ALL
  TO authenticated
  USING (
    public.is_admin()
    OR (public.has_blog_permission('manage_permissions', NULL) AND user_id <> auth.uid())
  )
  WITH CHECK (
    public.is_admin()
    OR (public.has_blog_permission('manage_permissions', NULL) AND user_id <> auth.uid())
  );

-- content_sites: blog-authorized users can read; admin or manage_site_settings can write
DROP POLICY IF EXISTS "content_sites_blog_read" ON public.content_sites;
CREATE POLICY "content_sites_blog_read"
  ON public.content_sites FOR SELECT
  TO authenticated
  USING (public.can_manage_blog());

DROP POLICY IF EXISTS "content_sites_admin_write" ON public.content_sites;
CREATE POLICY "content_sites_admin_write"
  ON public.content_sites FOR ALL
  TO authenticated
  USING (public.is_admin() OR public.has_blog_permission('manage_site_settings', NULL))
  WITH CHECK (public.is_admin() OR public.has_blog_permission('manage_site_settings', NULL));

-- blog_posts: granular per-action & per-site RLS
DROP POLICY IF EXISTS "blog_posts_managers_select" ON public.blog_posts;
CREATE POLICY "blog_posts_managers_select"
  ON public.blog_posts FOR SELECT
  TO authenticated
  USING (public.has_blog_permission('view_dashboard', site_id));

DROP POLICY IF EXISTS "blog_posts_managers_insert" ON public.blog_posts;
CREATE POLICY "blog_posts_managers_insert"
  ON public.blog_posts FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_blog_permission('create_articles', site_id)
    AND (status <> 'published' OR public.has_blog_permission('publish_articles', site_id))
  );

DROP POLICY IF EXISTS "blog_posts_managers_update" ON public.blog_posts;
CREATE POLICY "blog_posts_managers_update"
  ON public.blog_posts FOR UPDATE
  TO authenticated
  USING (
    public.has_blog_permission('edit_all_articles', site_id)
    OR (
      public.has_blog_permission('edit_own_articles', site_id)
      AND (created_by = auth.uid() OR author_id = auth.uid())
    )
    OR public.has_blog_permission('publish_articles', site_id)
    OR public.has_blog_permission('unpublish_articles', site_id)
  )
  WITH CHECK (
    (
      public.has_blog_permission('edit_all_articles', site_id)
      OR (
        public.has_blog_permission('edit_own_articles', site_id)
        AND (created_by = auth.uid() OR author_id = auth.uid())
      )
      OR public.has_blog_permission('publish_articles', site_id)
      OR public.has_blog_permission('unpublish_articles', site_id)
    )
    AND (status <> 'published' OR public.has_blog_permission('publish_articles', site_id))
  );

DROP POLICY IF EXISTS "blog_posts_managers_delete" ON public.blog_posts;
CREATE POLICY "blog_posts_managers_delete"
  ON public.blog_posts FOR DELETE
  TO authenticated
  USING (public.has_blog_permission('delete_articles', site_id));

-- blog_slug_redirects: authorized editors for that site
DROP POLICY IF EXISTS "blog_slug_redirects_managers_all" ON public.blog_slug_redirects;
CREATE POLICY "blog_slug_redirects_managers_all"
  ON public.blog_slug_redirects FOR ALL
  TO authenticated
  USING (public.has_blog_permission('view_dashboard', site_id))
  WITH CHECK (
    public.has_blog_permission('edit_all_articles', site_id)
    OR public.has_blog_permission('edit_own_articles', site_id)
  );

-- blog_post_revisions: scoped via parent post's site_id
DROP POLICY IF EXISTS "blog_post_revisions_managers_select" ON public.blog_post_revisions;
CREATE POLICY "blog_post_revisions_managers_select"
  ON public.blog_post_revisions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.blog_posts bp
      WHERE bp.id = post_id
        AND public.has_blog_permission('view_dashboard', bp.site_id)
    )
  );

DROP POLICY IF EXISTS "blog_post_revisions_managers_insert" ON public.blog_post_revisions;
CREATE POLICY "blog_post_revisions_managers_insert"
  ON public.blog_post_revisions FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.blog_posts bp
      WHERE bp.id = post_id
        AND (
          public.has_blog_permission('create_articles', bp.site_id)
          OR public.has_blog_permission('edit_all_articles', bp.site_id)
          OR public.has_blog_permission('edit_own_articles', bp.site_id)
          OR public.has_blog_permission('restore_revisions', bp.site_id)
        )
    )
  );

DROP POLICY IF EXISTS "blog_post_revisions_admin_delete" ON public.blog_post_revisions;
CREATE POLICY "blog_post_revisions_admin_delete"
  ON public.blog_post_revisions FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ─────────────────────────────────────────────────────
-- 8. Site-Isolated Public Read-Only Views (Integration Contract)
-- ─────────────────────────────────────────────────────
CREATE OR REPLACE VIEW public.public_blog_hor
WITH (security_invoker = false) AS
SELECT
  bp.id,
  cs.slug AS site_slug,
  cs.domain AS site_domain,
  bp.title,
  bp.slug,
  bp.excerpt,
  bp.cover_image_url,
  bp.cover_image_alt,
  bp.content_html,
  bp.category,
  bp.tags,
  bp.author_name,
  bp.seo_title,
  bp.meta_description,
  bp.focus_keywords,
  bp.canonical_url,
  bp.og_title,
  bp.og_description,
  bp.og_image_url,
  bp.reading_time_minutes,
  bp.faq_json,
  bp.schema_json,
  bp.published_at,
  bp.updated_at
FROM public.blog_posts bp
JOIN public.content_sites cs ON cs.id = bp.site_id
WHERE cs.slug = 'house-of-remedies'
  AND cs.is_active = true
  AND bp.status = 'published'
  AND bp.is_published = true
  AND (bp.published_at IS NULL OR bp.published_at <= now());

CREATE OR REPLACE VIEW public.public_blog_prachi
WITH (security_invoker = false) AS
SELECT
  bp.id,
  cs.slug AS site_slug,
  cs.domain AS site_domain,
  bp.title,
  bp.slug,
  bp.excerpt,
  bp.cover_image_url,
  bp.cover_image_alt,
  bp.content_html,
  bp.category,
  bp.tags,
  bp.author_name,
  bp.seo_title,
  bp.meta_description,
  bp.focus_keywords,
  bp.canonical_url,
  bp.og_title,
  bp.og_description,
  bp.og_image_url,
  bp.reading_time_minutes,
  bp.faq_json,
  bp.schema_json,
  bp.published_at,
  bp.updated_at
FROM public.blog_posts bp
JOIN public.content_sites cs ON cs.id = bp.site_id
WHERE cs.slug = 'prachi-ful-fagar'
  AND cs.is_active = true
  AND bp.status = 'published'
  AND bp.is_published = true
  AND (bp.published_at IS NULL OR bp.published_at <= now());

CREATE OR REPLACE VIEW public.public_blog_redirects_hor
WITH (security_invoker = false) AS
SELECT
  r.old_slug,
  bp.slug AS new_slug,
  bp.id AS post_id
FROM public.blog_slug_redirects r
JOIN public.blog_posts bp ON bp.id = r.post_id
JOIN public.content_sites cs ON cs.id = r.site_id
WHERE cs.slug = 'house-of-remedies'
  AND bp.status = 'published'
  AND bp.is_published = true;

CREATE OR REPLACE VIEW public.public_blog_redirects_prachi
WITH (security_invoker = false) AS
SELECT
  r.old_slug,
  bp.slug AS new_slug,
  bp.id AS post_id
FROM public.blog_slug_redirects r
JOIN public.blog_posts bp ON bp.id = r.post_id
JOIN public.content_sites cs ON cs.id = r.site_id
WHERE cs.slug = 'prachi-ful-fagar'
  AND bp.status = 'published'
  AND bp.is_published = true;

REVOKE ALL ON
  public.blog_permissions,
  public.content_sites,
  public.blog_posts,
  public.blog_post_revisions,
  public.blog_slug_redirects
FROM anon;

GRANT SELECT ON
  public.public_blog_hor,
  public.public_blog_prachi,
  public.public_blog_redirects_hor,
  public.public_blog_redirects_prachi
TO anon, authenticated;

-- ─────────────────────────────────────────────────────
-- 9. Storage Bucket `blog-images` & Policies
-- ─────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'blog-images',
  'blog-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

DROP POLICY IF EXISTS "Public can view blog images" ON storage.objects;
CREATE POLICY "Public can view blog images"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'blog-images');

DROP POLICY IF EXISTS "Authorized blog editors can upload blog images" ON storage.objects;
CREATE POLICY "Authorized blog editors can upload blog images"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'blog-images'
    AND (
      public.has_blog_permission('create_articles', NULL)
      OR public.has_blog_permission('edit_own_articles', NULL)
      OR public.has_blog_permission('edit_all_articles', NULL)
    )
  );

DROP POLICY IF EXISTS "Authorized blog editors can update blog images" ON storage.objects;
CREATE POLICY "Authorized blog editors can update blog images"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'blog-images'
    AND (
      public.has_blog_permission('edit_own_articles', NULL)
      OR public.has_blog_permission('edit_all_articles', NULL)
    )
  )
  WITH CHECK (
    bucket_id = 'blog-images'
    AND (
      public.has_blog_permission('edit_own_articles', NULL)
      OR public.has_blog_permission('edit_all_articles', NULL)
    )
  );

DROP POLICY IF EXISTS "Authorized blog editors can delete blog images" ON storage.objects;
CREATE POLICY "Authorized blog editors can delete blog images"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'blog-images'
    AND (
      public.has_blog_permission('delete_articles', NULL)
      OR public.has_blog_permission('edit_all_articles', NULL)
    )
  );
