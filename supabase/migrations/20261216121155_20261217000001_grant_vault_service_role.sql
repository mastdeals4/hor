/*
  # Grant service_role access to Vault for edge functions

  1. Purpose
  Edge functions run as service_role and must read/write `vault.secrets` to
  store company AI provider API keys. Extension tables do not always carry
  usable grants for service_role.

  2. Security
  - Grants are scoped to service_role ONLY. anon and authenticated roles
    receive nothing, so browser clients can never touch Vault.
*/
GRANT USAGE ON SCHEMA vault TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON vault.secrets TO service_role;
GRANT SELECT ON vault.decrypted_secrets TO service_role;