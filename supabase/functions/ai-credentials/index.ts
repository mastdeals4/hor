// HOR App company AI credentials edge function (Vault-backed, admin-managed)
// Vault storage: company API keys live in vault.secrets; this function reads
// decrypted values ONLY server-side via service_role. No endpoint ever returns
// plaintext or ciphertext keys to a client.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  AI_PROVIDER_REGISTRY,
  isValidModelForProvider,
  isValidProviderId,
  ProviderRequestError,
  testProviderConnection,
  type AiProviderId,
} from "../_shared/aiProviders.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

type SupabaseAdminClient = ReturnType<typeof createClient>;

interface CompanyCredRow {
  provider_id: string;
  selected_model: string;
  is_default: boolean;
  billing_acknowledged: boolean;
  key_last4: string | null;
  connection_status: "untested" | "connected" | "failed";
  last_tested_at: string | null;
  last_error: string | null;
  vault_secret_id: string | null;
}

async function requireAdmin(adminClient: SupabaseAdminClient, userId: string) {
  const { data: profile } = await adminClient
    .from("user_profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  if (profile?.role !== "admin") {
    return jsonResponse({ error: "Admin access required" }, 403);
  }
  return null;
}

// Store (or replace) the provider API key in Vault and record only metadata
async function upsertSecret(
  adminClient: SupabaseAdminClient,
  providerId: string,
  apiKey: string
): Promise<string> {
  const { data: existing } = await adminClient
    .from("company_ai_credentials")
    .select("vault_secret_id")
    .eq("provider_id", providerId)
    .maybeSingle();

  if (existing?.vault_secret_id) {
    const { error } = await adminClient
      .schema("vault")
      .from("secrets")
      .update({ secret: apiKey, updated_at: new Date().toISOString() })
      .eq("id", existing.vault_secret_id);
    if (error) throw error;
    return existing.vault_secret_id;
  }

  const { data: inserted, error } = await adminClient
    .schema("vault")
    .from("secrets")
    .insert({ name: `company_ai_key_${providerId}`, secret: apiKey })
    .select("id")
    .single();
  if (error) throw error;
  return inserted.id as string;
}

async function deleteSecret(adminClient: SupabaseAdminClient, secretId: string) {
  if (!secretId) return;
  await adminClient.schema("vault").from("secrets").delete().eq("id", secretId);
}

async function readSecret(
  adminClient: SupabaseAdminClient,
  secretId: string
): Promise<string | null> {
  const { data } = await adminClient
    .schema("vault")
    .from("decrypted_secrets")
    .select("decrypted_secret")
    .eq("id", secretId)
    .maybeSingle();
  return (data?.decrypted_secret as string | undefined) ?? null;
}

async function getMergedMetadata(adminClient: SupabaseAdminClient) {
  const [settingsRes, credsRes] = await Promise.all([
    adminClient
      .from("ai_provider_settings")
      .select("*")
      .order("sort_order", { ascending: true }),
    adminClient
      .from("company_ai_credentials")
      .select(
        "provider_id, selected_model, is_default, billing_acknowledged, key_last4, connection_status, last_tested_at, last_error"
      ),
  ]);
  if (settingsRes.error) throw settingsRes.error;
  if (credsRes.error) throw credsRes.error;

  const credMap = new Map((credsRes.data || []).map((c) => [c.provider_id, c]));
  return (settingsRes.data || []).map((s) => {
    const cred = credMap.get(s.provider_id);
    const def = isValidProviderId(s.provider_id)
      ? AI_PROVIDER_REGISTRY[s.provider_id]
      : null;
    return {
      provider_id: s.provider_id,
      display_name: s.display_name,
      is_enabled: s.is_enabled,
      is_free_tier_available: s.is_free_tier_available,
      requires_billing_warning: s.requires_billing_warning,
      configured: Boolean(cred),
      selected_model: cred?.selected_model || def?.defaultModel || "",
      is_default: Boolean(cred?.is_default),
      billing_acknowledged: Boolean(cred?.billing_acknowledged),
      key_last4: cred?.key_last4 || null,
      connection_status: cred?.connection_status || "untested",
      last_tested_at: cred?.last_tested_at || null,
      last_error: cred?.last_error || null,
    };
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Missing authorization header" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authErr } = await callerClient.auth.getUser();
    if (authErr || !user) return jsonResponse({ error: "Not authenticated" }, 401);

    const adminClient = createClient(supabaseUrl, serviceKey);
    const body = (await req.json()) as {
      action?: string;
      providerId?: string;
      model?: string;
      apiKey?: string;
      isDefault?: boolean;
      billingAcknowledged?: boolean;
      isEnabled?: boolean;
      userId?: string;
      canUseAi?: boolean;
    };

    const action = body.action || "list";

    // Any authenticated user (with an enabled provider configured) may list
    // NON-SECRET metadata so the Blog AI Assistant can show provider choice.
    if (action === "list") {
      return jsonResponse({ providers: await getMergedMetadata(adminClient) });
    }

    if (action === "list_staff_permissions") {
      const deny = await requireAdmin(adminClient, user.id);
      if (deny) return deny;
      // List every staff/admin profile with their grant state (left join)
      const { data, error } = await adminClient
        .from("user_profiles")
        .select(
          "id, email, display_name, username, role, ai_staff_permissions(can_use_ai, granted_at, updated_at)"
        )
        .order("email", { ascending: true });
      if (error) throw error;
      const permissions = (data || []).map((p) => {
        const perm = Array.isArray(p.ai_staff_permissions)
          ? p.ai_staff_permissions[0]
          : p.ai_staff_permissions;
        return {
          user_id: p.id,
          email: p.email,
          display_name: p.display_name || p.username || null,
          username: p.username || null,
          role: p.role,
          can_use_ai: p.role === "admin" ? true : Boolean(perm?.can_use_ai),
          granted_at: perm?.granted_at ?? null,
          updated_at: perm?.updated_at ?? null,
        };
      });
      return jsonResponse({ permissions });
    }

    if (action === "set_staff_permission") {
      const deny = await requireAdmin(adminClient, user.id);
      if (deny) return deny;
      if (!body.userId || typeof body.canUseAi !== "boolean") {
        return jsonResponse({ error: "userId and canUseAi are required" }, 400);
      }
      const { error } = await adminClient
        .from("ai_staff_permissions")
        .upsert(
          {
            user_id: body.userId,
            can_use_ai: body.canUseAi,
            granted_by: user.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
      if (error) throw error;
      return jsonResponse({ success: true });
    }

    // All remaining actions are admin-only (company credential management)
    const deny = await requireAdmin(adminClient, user.id);
    if (deny) return deny;

    if (action === "admin_toggle_provider") {
      if (!body.providerId || !isValidProviderId(body.providerId)) {
        return jsonResponse({ error: "Valid providerId is required" }, 400);
      }
      const { error: updErr } = await adminClient
        .from("ai_provider_settings")
        .update({
          is_enabled: Boolean(body.isEnabled),
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        })
        .eq("provider_id", body.providerId);
      if (updErr) throw updErr;
      return jsonResponse({ providers: await getMergedMetadata(adminClient) });
    }

    if (!body.providerId || !isValidProviderId(body.providerId)) {
      return jsonResponse({ error: "Unsupported or invalid AI provider" }, 400);
    }
    const providerId: AiProviderId = body.providerId;

    const { data: providerSetting } = await adminClient
      .from("ai_provider_settings")
      .select("*")
      .eq("provider_id", providerId)
      .maybeSingle();
    if (!providerSetting) return jsonResponse({ error: "Provider not found" }, 404);

    if (action === "save") {
      if (!providerSetting.is_enabled) {
        return jsonResponse(
          { error: `${providerSetting.display_name} is currently disabled by an administrator.` },
          403
        );
      }
      if (providerSetting.requires_billing_warning && !body.billingAcknowledged) {
        return jsonResponse(
          { error: "Please acknowledge the provider billing notice before saving." },
          400
        );
      }
      const rawKey = (body.apiKey || "").trim();
      if (rawKey.length < 8) {
        return jsonResponse({ error: "Please enter a valid API key." }, 400);
      }
      const model = body.model || AI_PROVIDER_REGISTRY[providerId].defaultModel;
      if (!isValidModelForProvider(providerId, model)) {
        return jsonResponse(
          { error: "Selected model is not in the validated provider model registry." },
          400
        );
      }

      let connectionStatus: "connected" | "failed" = "connected";
      let lastError: string | null = null;
      try {
        await testProviderConnection(providerId, model, rawKey);
      } catch (err) {
        connectionStatus = "failed";
        lastError = err instanceof Error ? err.message : "Connection test failed";
      }

      const secretId = await upsertSecret(adminClient, providerId, rawKey);

      // Ensure exactly one company default: honor the explicit request, else
      // auto-assign default when no other default exists yet.
      const { data: existingDefault } = await adminClient
        .from("company_ai_credentials")
        .select("provider_id")
        .eq("is_default", true)
        .neq("provider_id", providerId)
        .maybeSingle();

      const shouldBeDefault = body.isDefault
        ? true
        : body.isDefault === false
          ? false
          : !existingDefault;

      if (shouldBeDefault) {
        await adminClient
          .from("company_ai_credentials")
          .update({ is_default: false })
          .neq("provider_id", providerId);
      }

      const { error: upsertErr } = await adminClient
        .from("company_ai_credentials")
        .upsert(
          {
            provider_id: providerId,
            selected_model: model,
            is_default: shouldBeDefault,
            billing_acknowledged: Boolean(body.billingAcknowledged),
            key_last4: rawKey.slice(-4),
            connection_status: connectionStatus,
            last_tested_at: new Date().toISOString(),
            last_error: lastError,
            vault_secret_id: secretId,
            updated_by: user.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "provider_id" }
        );
      if (upsertErr) throw upsertErr;

      return jsonResponse({
        providers: await getMergedMetadata(adminClient),
        testResult: { status: connectionStatus, error: lastError },
      });
    }

    if (action === "test") {
      if (!providerSetting.is_enabled) {
        return jsonResponse(
          { error: `${providerSetting.display_name} is disabled by an administrator.` },
          403
        );
      }
      const model = body.model || providerSetting.selected_model ||
        AI_PROVIDER_REGISTRY[providerId].defaultModel;
      if (!isValidModelForProvider(providerId, model)) {
        return jsonResponse({ error: "Invalid model selected." }, 400);
      }

      let apiKeyToTest = (body.apiKey || "").trim();
      let fromStored = false;
      if (!apiKeyToTest) {
        const { data: cred } = await adminClient
          .from("company_ai_credentials")
          .select("vault_secret_id")
          .eq("provider_id", providerId)
          .maybeSingle();
        if (!cred?.vault_secret_id) {
          return jsonResponse({ error: "No company API key saved for this provider." }, 404);
        }
        const decrypted = await readSecret(adminClient, cred.vault_secret_id);
        if (!decrypted) {
          return jsonResponse({ error: "Stored key could not be read from Vault." }, 500);
        }
        apiKeyToTest = decrypted;
        fromStored = true;
      }

      let connectionStatus: "connected" | "failed" = "connected";
      let lastError: string | null = null;
      try {
        await testProviderConnection(providerId, model, apiKeyToTest);
      } catch (err) {
        connectionStatus = "failed";
        lastError = err instanceof Error ? err.message : "Connection test failed";
      }

      if (fromStored) {
        await adminClient
          .from("company_ai_credentials")
          .update({
            connection_status: connectionStatus,
            last_tested_at: new Date().toISOString(),
            last_error: lastError,
            updated_at: new Date().toISOString(),
          })
          .eq("provider_id", providerId);
      }

      return jsonResponse({
        status: connectionStatus,
        error: lastError,
        providers: fromStored ? await getMergedMetadata(adminClient) : undefined,
      });
    }

    if (action === "set_default") {
      const { data: cred } = await adminClient
        .from("company_ai_credentials")
        .select("provider_id")
        .eq("provider_id", providerId)
        .maybeSingle();
      if (!cred) {
        return jsonResponse({ error: "Save an API key for this provider first." }, 400);
      }
      await adminClient
        .from("company_ai_credentials")
        .update({ is_default: false });
      await adminClient
        .from("company_ai_credentials")
        .update({ is_default: true, updated_at: new Date().toISOString() })
        .eq("provider_id", providerId);
      return jsonResponse({ providers: await getMergedMetadata(adminClient) });
    }

    if (action === "update_model") {
      const model = body.model || "";
      if (!isValidModelForProvider(providerId, model)) {
        return jsonResponse({ error: "Invalid model selected." }, 400);
      }
      const { error } = await adminClient
        .from("company_ai_credentials")
        .update({ selected_model: model, updated_at: new Date().toISOString() })
        .eq("provider_id", providerId);
      if (error) throw error;
      return jsonResponse({ providers: await getMergedMetadata(adminClient) });
    }

    if (action === "delete") {
      const { data: cred } = await adminClient
        .from("company_ai_credentials")
        .select("vault_secret_id")
        .eq("provider_id", providerId)
        .maybeSingle();
      if (cred?.vault_secret_id) {
        await deleteSecret(adminClient, cred.vault_secret_id);
      }
      await adminClient
        .from("company_ai_credentials")
        .delete()
        .eq("provider_id", providerId);
      return jsonResponse({ providers: await getMergedMetadata(adminClient) });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    if (err instanceof ProviderRequestError) {
      return jsonResponse({ error: err.message }, err.statusCode);
    }
    const msg =
      err instanceof Error
        ? err.message
        : err && typeof err === "object" && "message" in err && typeof (err as { message?: unknown }).message === "string"
          ? (err as { message: string }).message
          : "Unexpected error";
    return jsonResponse({ error: msg }, 500);
  }
});
