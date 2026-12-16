/*
  # Shared Company AI Credentials (Vault-backed) + Staff AI Permissions

  1. What this does
  Replaces per-user BYOK credentials with company-level shared AI credentials.
  API keys are stored in Supabase Vault (`vault.secrets`), which provides
  built-in encryption-at-rest with managed keys — no manual
  AI_CREDENTIALS_ENCRYPTION_KEY environment secret is required. Only the
  service_role (Edge Functions) can read Vault.

  2. New tables
  - `company_ai_credentials` — one row per provider (groq, gemini, openai,
    anthropic, mistral, openrouter). Holds ONLY non-secret metadata
    (selected model, default flag, masked last-4, connection status). The
    actual API key lives in `vault.secrets`; `vault_secret_id` holds the
    secret's id. Direct table access by anon/authenticated is revoked.
  - `ai_staff_permissions` — one row per staff member; `can_use_ai` boolean
    grants/revokes that person's right to use the shared company AI.
    Grants are made by an admin.
  - `company_ai_usage` — usage log (who used which provider/model, tokens,
    outcome) for tracking and rate-limit diagnostics.

  3. New functions
  - `can_use_company_ai(p_user_id uuid)` SECURITY DEFINER helper: true for
    admins and for staff with an active `can_use_ai` grant. Used by edge
    functions and RLS. Execute revoked from public/anon.

  4. Security (RLS, grants)
  - RLS enabled on all three tables.
  - `ai_staff_permissions`: authenticated can SELECT only their own row or be
    admin; writes only via service_role.
  - `company_ai_usage`: authenticated can SELECT own rows or be admin.
  - `company_ai_credentials`: REVOKE ALL from anon/authenticated (metadata
    only table anyway); all access via service_role edge functions so no
    browser endpoint can ever read credential metadata or Vault secrets.
  - service_role granted exactly what the edge functions need on each table.

  5. Data
  - Enables AI for Nikhil's existing account, matched by his real account
    email in `user_profiles` (not guessed), as requested. No-op on rebuilds
    where the account does not exist.

  6. Notes
  - The old `user_ai_credentials` table is intentionally NOT touched here
    (separate cleanup step, confirmed empty).
  - `ai_provider_settings` (global enable/disable per provider) is kept and
    reused unchanged.
*/

-- ─────────────────────────────────────────────────────
-- 1. Company AI credentials metadata (secret lives in Vault)
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.company_ai_credentials (
  provider_id text PRIMARY KEY REFERENCES public.ai_provider_settings(provider_id) ON DELETE CASCADE,
  selected_model text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  billing_acknowledged boolean NOT NULL DEFAULT false,
  key_last4 text,
  connection_status text NOT NULL DEFAULT 'untested'
    CHECK (connection_status IN ('untested', 'connected', 'failed')),
  last_tested_at timestamptz,
  last_error text,
  vault_secret_id uuid,
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.company_ai_credentials ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.company_ai_credentials FROM anon, authenticated;
GRANT ALL ON public.company_ai_credentials TO service_role;

-- ─────────────────────────────────────────────────────
-- 2. Staff AI usage permissions (admin-managed)
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_staff_permissions (
  user_id uuid PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  can_use_ai boolean NOT NULL DEFAULT false,
  granted_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_staff_permissions_can_use_ai
  ON public.ai_staff_permissions (can_use_ai)
  WHERE can_use_ai = true;

ALTER TABLE public.ai_staff_permissions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.ai_staff_permissions TO authenticated;
GRANT ALL ON public.ai_staff_permissions TO service_role;

DROP POLICY IF EXISTS "ai_staff_read_own_or_admin" ON public.ai_staff_permissions;
CREATE POLICY "ai_staff_read_own_or_admin"
  ON public.ai_staff_permissions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- ─────────────────────────────────────────────────────
-- 3. AI usage tracking log
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.company_ai_usage (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  provider_id text NOT NULL,
  model text NOT NULL,
  operation text NOT NULL,
  success boolean NOT NULL DEFAULT true,
  error_message text,
  prompt_tokens integer,
  completion_tokens integer,
  total_tokens integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_company_ai_usage_user_created
  ON public.company_ai_usage (user_id, created_at DESC);

ALTER TABLE public.company_ai_usage ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.company_ai_usage TO authenticated;
GRANT SELECT, INSERT ON public.company_ai_usage TO service_role;
GRANT USAGE ON SEQUENCE public.company_ai_usage_id_seq TO service_role;

DROP POLICY IF EXISTS "ai_usage_read_own_or_admin" ON public.company_ai_usage;
CREATE POLICY "ai_usage_read_own_or_admin"
  ON public.company_ai_usage FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- ─────────────────────────────────────────────────────
-- 4. Permission helper (SECURITY DEFINER)
-- ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.can_use_company_ai(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.is_admin()
     OR EXISTS (
       SELECT 1
       FROM public.ai_staff_permissions
       WHERE user_id = p_user_id
         AND can_use_ai = true
     );
$$;

REVOKE EXECUTE ON FUNCTION public.can_use_company_ai(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_use_company_ai(uuid) TO authenticated, service_role;

-- ─────────────────────────────────────────────────────
-- 5. Enable AI for Nikhil's existing account (by real account email)
-- ─────────────────────────────────────────────────────
INSERT INTO public.ai_staff_permissions (user_id, can_use_ai, granted_by)
SELECT u.id, true, NULL
FROM public.user_profiles u
WHERE u.email = 'nikhil@prachifulagar.app'
ON CONFLICT (user_id) DO UPDATE SET can_use_ai = true, updated_at = now();
