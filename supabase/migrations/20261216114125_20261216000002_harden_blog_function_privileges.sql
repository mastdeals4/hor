/*
  # Harden blog helper function EXECUTE privileges

  1. Problem
     - Postgres grants EXECUTE on new functions to PUBLIC by default, so the two
       blog trigger functions (blog_posts_before_write, blog_posts_after_update_redirect)
       and the permission helpers were directly callable via the Data API RPC endpoint.

  2. Security changes
     - REVOKE EXECUTE on the two trigger functions from PUBLIC, anon, authenticated.
       They are only invoked by triggers, never called directly.
     - REVOKE EXECUTE on has_blog_permission and can_manage_blog from PUBLIC and anon.
       They remain callable by authenticated users (frontend and edge functions use them).
*/

REVOKE EXECUTE ON FUNCTION public.blog_posts_before_write() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.blog_posts_after_update_redirect() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.has_blog_permission(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_blog_permission(text, uuid) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.can_manage_blog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_blog() TO authenticated, service_role;
