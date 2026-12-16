/*
  # Multi-Provider AI Settings & Personal BYOK Credentials

  Additive-only migration:
    - `public.ai_provider_settings`: Admin-controlled global enablement for the 6 official providers
      (gemini, openai, anthropic, groq, mistral, openrouter).
    - `public.user_ai_credentials`: Per-user AES-256-GCM encrypted API keys.
      Ordinary clients (`anon`, `authenticated`) have ZERO direct table access (`REVOKE ALL`).
      All reads/writes/tests/deletes happen exclusively via authenticated Edge Functions
      using `AI_CREDENTIALS_ENCRYPTION_KEY` in Supabase Edge Function Secrets.
*/

-- ─────────────────────────────────────────────────────
-- 1. Global AI Provider Settings (`ai_provider_settings`)
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_provider_settings (
  provider_id text PRIMARY KEY,
  display_name text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT true,
  is_free_tier_available boolean NOT NULL DEFAULT false,
  requires_billing_warning boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.ai_provider_settings (
  provider_id,
  display_name,
  is_enabled,
  is_free_tier_available,
  requires_billing_warning,
  sort_order
)
VALUES
  ('groq',       'Groq',             true, true,  false, 1),
  ('gemini',     'Google Gemini',    true, true,  true,  2),
  ('openai',     'OpenAI',           true, false, true,  3),
  ('anthropic',  'Anthropic Claude', true, false, true,  4),
  ('mistral',    'Mistral',          true, true,  true,  5),
  ('openrouter', 'OpenRouter',       true, true,  true,  6)
ON CONFLICT (provider_id) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  is_free_tier_available = EXCLUDED.is_free_tier_available,
  requires_billing_warning = EXCLUDED.requires_billing_warning,
  sort_order = EXCLUDED.sort_order;

ALTER TABLE public.ai_provider_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_provider_settings_read" ON public.ai_provider_settings;
CREATE POLICY "ai_provider_settings_read"
  ON public.ai_provider_settings FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "ai_provider_settings_admin_write" ON public.ai_provider_settings;
CREATE POLICY "ai_provider_settings_admin_write"
  ON public.ai_provider_settings FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT ON public.ai_provider_settings TO authenticated;

-- ─────────────────────────────────────────────────────
-- 2. Per-User Encrypted BYOK Credentials (`user_ai_credentials`)
--    - Direct client access is completely revoked (`REVOKE ALL`).
--    - Only Edge Functions (service_role) access this table,
--      always scoped to `auth.uid()` from the verified JWT.
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_ai_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  provider_id text NOT NULL REFERENCES public.ai_provider_settings(provider_id) ON DELETE CASCADE,
  selected_model text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  billing_acknowledged boolean NOT NULL DEFAULT false,
  encrypted_api_key text NOT NULL,
  encryption_iv text NOT NULL,
  key_last4 text NOT NULL,
  connection_status text NOT NULL DEFAULT 'untested'
    CHECK (connection_status IN ('untested', 'connected', 'failed')),
  last_tested_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_ai_credentials_user_provider_unique UNIQUE (user_id, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_user_ai_credentials_user_id
  ON public.user_ai_credentials (user_id);

ALTER TABLE public.user_ai_credentials ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_ai_credentials FROM anon, authenticated;
GRANT ALL ON public.user_ai_credentials TO service_role;
