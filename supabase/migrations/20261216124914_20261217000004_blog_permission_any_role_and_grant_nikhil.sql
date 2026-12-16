/*
  # Blog access for any explicitly-granted user (not just staff role)

  1. Purpose
  Blog access must be controlled by explicit admin-granted per-user permissions
  in `blog_permissions`, not restricted exclusively to the `staff` role.
  Previously, `has_blog_permission()` hard-coded an allow-list of roles
  (staff only) and rejected every other non-admin role (accountant,
  office_staff, user) before ever consulting the permissions table.

  2. Function change
  - `public.has_blog_permission(text, uuid)`: admins keep full access; every
    OTHER role (any role, or none) is now evaluated against the caller's
    `blog_permissions` row. Users with no row, or rows lacking the requested
    permission, get false — nobody gains access by default. Site scoping and
    the permission-flag mapping are unchanged.

  3. Data: enable Nikhil's Blog access
  - Grants Nikhil's real account (matched by email
    nikhil@prachifulagar.app, id 70462c5d-de74-4e7b-a1eb-e4dc42c8dd67)
    exactly: view dashboard, create articles, edit own articles, manage SEO.
  - Allowed website: prachi-ful-fagar only.
  - Explicitly NOT granted: publish, unpublish, delete, edit-all,
    restore revisions, site settings, or manage permissions. Admin retains
    publishing control.
  - His global ERP role (`staff`) is unchanged, and his existing AI usage
    permission row in `ai_staff_permissions` is untouched.

  4. Security
  - RLS on `blog_permissions` unchanged; the function remains SECURITY
    DEFINER with a locked search_path, and stays revoked from anon.
*/
CREATE OR REPLACE FUNCTION public.has_blog_permission(p_perm text, p_site_id uuid DEFAULT NULL::uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE EXECUTE ON FUNCTION public.has_blog_permission(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_blog_permission(text, uuid) TO authenticated, service_role;

-- ─────────────────────────────────────────────────────
-- Grant Nikhil's Blog permissions (matched by his real account email)
-- ─────────────────────────────────────────────────────
INSERT INTO public.blog_permissions (
  user_id,
  can_view_dashboard,
  can_create_articles,
  can_edit_own_articles,
  can_manage_seo,
  allowed_site_slugs,
  updated_by,
  updated_at
)
SELECT u.id, true, true, true, true, ARRAY['prachi-ful-fagar']::text[], NULL, now()
FROM public.user_profiles u
WHERE u.email = 'nikhil@prachifulagar.app'
ON CONFLICT (user_id) DO UPDATE SET
  can_view_dashboard = true,
  can_create_articles = true,
  can_edit_own_articles = true,
  can_manage_seo = true,
  allowed_site_slugs = ARRAY['prachi-ful-fagar']::text[],
  updated_at = now();