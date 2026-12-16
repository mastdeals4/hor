/*
  # Drop obsolete per-user BYOK credentials table

  1. Purpose
  The per-user AES-GCM BYOK credential system has been replaced by
  company-level shared credentials stored in Supabase Vault. This table was
  verified to contain 0 rows before dropping, so no data is lost.

  2. Safety
  - `public.user_ai_credentials` confirmed empty (SELECT count(*) = 0)
    immediately before this migration.
  - No other table references it.
*/
DROP TABLE IF EXISTS public.user_ai_credentials;