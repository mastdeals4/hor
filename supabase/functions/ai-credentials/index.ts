// HOR App AI credentials edge function
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  AI_PROVIDER_REGISTRY,
  decryptApiKey,
  encryptApiKey,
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
    const encryptionSecret = Deno.env.get("AI_CREDENTIALS_ENCRYPTION_KEY") || "";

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
    };

    const action = body.action || "list";

    // Helper: list merged provider settings + safe user metadata (never ciphertext or plaintext)
    const getMergedList = async () => {
      const [settingsRes, credsRes] = await Promise.all([
        adminClient
          .from("ai_provider_settings")
          .select("*")
          .order("sort_order", { ascending: true }),
        adminClient
          .from("user_ai_credentials")
          .select(
            "provider_id, selected_model, is_default, billing_acknowledged, key_last4, connection_status, last_tested_at, last_error, updated_at"
          )
          .eq("user_id", user.id),
      ]);

      if (settingsRes.error) throw settingsRes.error;
      if (credsRes.error) throw credsRes.error;

      const credMap = new Map(
        (credsRes.data || []).map((c) => [c.provider_id, c])
      );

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
    };

    if (action === "list") {
      const providers = await getMergedList();
      return jsonResponse({
        providers,
        encryptionConfigured: encryptionSecret.trim().length >= 16,
      });
    }

    if (action === "admin_toggle_provider") {
      const { data: profile } = await adminClient
        .from("user_profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.role !== "admin") {
        return jsonResponse({ error: "Admin access required" }, 403);
      }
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
      return jsonResponse({ providers: await getMergedList() });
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

    if (!providerSetting) {
      return jsonResponse({ error: "Provider not found" }, 404);
    }

    if (action === "save") {
      if (!providerSetting.is_enabled) {
        return jsonResponse({ error: `${providerSetting.display_name} is currently disabled by an administrator.` }, 403);
      }
      if (providerSetting.requires_billing_warning && !body.billingAcknowledged) {
        return jsonResponse({ error: "Please acknowledge the provider billing notice before saving." }, 400);
      }
      const rawKey = (body.apiKey || "").trim();
      if (rawKey.length < 8) {
        return jsonResponse({ error: "Please enter a valid API key." }, 400);
      }
      const model = body.model || AI_PROVIDER_REGISTRY[providerId].defaultModel;
      if (!isValidModelForProvider(providerId, model)) {
        return jsonResponse({ error: "Selected model is not in the validated provider model registry." }, 400);
      }

      const encrypted = await encryptApiKey(rawKey, encryptionSecret);

      // Test connection on save so status is immediately accurate
      let connectionStatus: "connected" | "failed" = "connected";
      let lastError: string | null = null;
      try {
        await testProviderConnection(providerId, model, rawKey);
      } catch (err) {
        connectionStatus = "failed";
        lastError = err instanceof Error ? err.message : "Connection test failed";
      }

      if (body.isDefault) {
        await adminClient
          .from("user_ai_credentials")
          .update({ is_default: false })
          .eq("user_id", user.id);
      } else {
        // If user has no other default, make this the default automatically
        const { count } = await adminClient
          .from("user_ai_credentials")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("is_default", true);
        if ((count ?? 0) === 0) {
          body.isDefault = true;
        }
      }

      const { error: upsertErr } = await adminClient
        .from("user_ai_credentials")
        .upsert(
          {
            user_id: user.id,
            provider_id: providerId,
            selected_model: model,
            is_default: Boolean(body.isDefault),
            billing_acknowledged: Boolean(body.billingAcknowledged),
            encrypted_api_key: encrypted.encrypted_api_key,
            encryption_iv: encrypted.encryption_iv,
            key_last4: encrypted.key_last4,
            connection_status: connectionStatus,
            last_tested_at: new Date().toISOString(),
            last_error: lastError,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,provider_id" }
        );
      if (upsertErr) throw upsertErr;

      return jsonResponse({
        providers: await getMergedList(),
        testResult: { status: connectionStatus, error: lastError },
      });
    }

    if (action === "test") {
      if (!providerSetting.is_enabled) {
        return jsonResponse({ error: `${providerSetting.display_name} is disabled by an administrator.` }, 403);
      }
      const model = body.model || AI_PROVIDER_REGISTRY[providerId].defaultModel;
      if (!isValidModelForProvider(providerId, model)) {
        return jsonResponse({ error: "Invalid model selected." }, 400);
      }

      let apiKeyToTest = (body.apiKey || "").trim();
      let fromStored = false;
      if (!apiKeyToTest) {
        const { data: existing } = await adminClient
          .from("user_ai_credentials")
          .select("encrypted_api_key, encryption_iv")
          .eq("user_id", user.id)
          .eq("provider_id", providerId)
          .maybeSingle();
        if (!existing) {
          return jsonResponse({ error: "No saved API key found for this provider." }, 404);
        }
        apiKeyToTest = await decryptApiKey(
          existing.encrypted_api_key,
          existing.encryption_iv,
          encryptionSecret
        );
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
          .from("user_ai_credentials")
          .update({
            connection_status: connectionStatus,
            last_tested_at: new Date().toISOString(),
            last_error: lastError,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", user.id)
          .eq("provider_id", providerId);
      }

      return jsonResponse({
        status: connectionStatus,
        error: lastError,
        providers: fromStored ? await getMergedList() : undefined,
      });
    }

    if (action === "set_default") {
      const { data: existing } = await adminClient
        .from("user_ai_credentials")
        .select("id")
        .eq("user_id", user.id)
        .eq("provider_id", providerId)
        .maybeSingle();
      if (!existing) {
        return jsonResponse({ error: "Configure and save an API key for this provider first." }, 400);
      }
      await adminClient
        .from("user_ai_credentials")
        .update({ is_default: false })
        .eq("user_id", user.id);
      await adminClient
        .from("user_ai_credentials")
        .update({ is_default: true, updated_at: new Date().toISOString() })
        .eq("user_id", user.id)
        .eq("provider_id", providerId);
      return jsonResponse({ providers: await getMergedList() });
    }

    if (action === "update_model") {
      const model = body.model || "";
      if (!isValidModelForProvider(providerId, model)) {
        return jsonResponse({ error: "Invalid model selected." }, 400);
      }
      await adminClient
        .from("user_ai_credentials")
        .update({ selected_model: model, updated_at: new Date().toISOString() })
        .eq("user_id", user.id)
        .eq("provider_id", providerId);
      return jsonResponse({ providers: await getMergedList() });
    }

    if (action === "delete") {
      await adminClient
        .from("user_ai_credentials")
        .delete()
        .eq("user_id", user.id)
        .eq("provider_id", providerId);
      return jsonResponse({ providers: await getMergedList() });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    if (err instanceof ProviderRequestError) {
      return jsonResponse({ error: err.message }, err.statusCode);
    }
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected error" },
      500
    );
  }
});
