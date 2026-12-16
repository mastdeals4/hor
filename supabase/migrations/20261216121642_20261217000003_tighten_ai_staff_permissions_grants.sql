/*
  # Tighten grants on ai_staff_permissions

  1. Purpose
  Default database grants gave anon and authenticated full CRUD on
  `ai_staff_permissions`. The app only ever reads this table from the browser
  (own row or admin, via RLS) and writes it exclusively through the
  ai-credentials edge function using service_role.

  2. Security changes
  - REVOKE ALL from anon.
  - authenticated keeps SELECT only.
  - service_role keeps full access for the edge function.
*/
REVOKE ALL ON public.ai_staff_permissions FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.ai_staff_permissions FROM authenticated;
GRANT SELECT ON public.ai_staff_permissions TO authenticated;
GRANT ALL ON public.ai_staff_permissions TO service_role;