// HOR App blog AI assist edge function
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  AI_PROVIDER_REGISTRY,
  decryptApiKey,
  isValidProviderId,
  ProviderRequestError,
  runProviderCompletion,
  type AiProviderId,
} from "../_shared/aiProviders.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

type AiOperation =
  | "status"
  | "generate_article"
  | "outline"
  | "titles"
  | "intro_conclusion"
  | "faqs"
  | "seo_audit"
  | "rewrite"
  | "improve"
  | "expand"
  | "shorten"
  | "simplify"
  | "change_tone"
  | "improve_seo"
  | "grammar"
  | "caption_alt";

interface AiAssistRequest {
  operation?: AiOperation;
  providerId?: string;
  topic?: string;
  selectedText?: string;
  fullContentText?: string;
  title?: string;
  siteName?: string;
  siteDomain?: string;
  category?: string;
  targetAudience?: string;
  keywords?: string[];
  length?: "short" | "medium" | "long";
  tone?: string;
}

const MAX_INPUT_CHARS = 12000;
const MAX_OUTPUT_TOKENS = 2400;
const lastRequestByUser = new Map<string, number>();

function jsonResponse(payload: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extraHeaders },
  });
}

function buildPrompts(op: AiOperation, body: AiAssistRequest): { system: string; user: string; maxTokens: number } {
  const site = `${body.siteName || "House of Remedies"} (${body.siteDomain || "houseofremedies.in"})`;
  const guardrails = `Strict editorial rules:
- Optimize for clarity, helpfulness, conventional SEO, and AI answer engines.
- NEVER fabricate statistics, studies, citations, testimonials, or references.
- If a claim would require external verification, list it in "fact_check_notes".
- Never guarantee search rankings or AI citations.
- Return ONLY valid JSON.`;

  const isSelectionOp = [
    "rewrite",
    "improve",
    "expand",
    "shorten",
    "simplify",
    "change_tone",
    "improve_seo",
    "grammar",
  ].includes(op);

  if (isSelectionOp) {
    return {
      maxTokens: 1200,
      system: `You are an expert editor for ${site}. ${guardrails}
Return JSON with keys:
{
  "rewritten_text": string,
  "explanation": string,
  "fact_check_notes": string[]
}`,
      user: `Operation: ${op}
Tone: ${body.tone || "Warm, clear, authoritative"}
Keywords: ${(body.keywords || []).join(", ") || "None"}
Selected Text:
${(body.selectedText || "").slice(0, MAX_INPUT_CHARS)}`,
    };
  }

  if (op === "caption_alt") {
    return {
      maxTokens: 600,
      system: `You are an accessibility & SEO editor for ${site}. ${guardrails}
Return JSON: { "caption": string, "alt_text": string, "fact_check_notes": string[] }`,
      user: `Article Title: ${body.title || ""}
Topic/Context: ${(body.topic || body.selectedText || "").slice(0, 2000)}`,
    };
  }

  if (op === "seo_audit") {
    return {
      maxTokens: 1600,
      system: `You are an SEO & AI-search (AEO/GEO) strategist for ${site}. ${guardrails}
Return JSON:
{
  "primary_keyword": string,
  "secondary_keywords": string[],
  "search_intent": string,
  "seo_title": string (max 60 chars),
  "meta_description": string (max 155 chars),
  "suggested_slug": string,
  "heading_recommendations": string[],
  "missing_topics": string[],
  "internal_link_ideas": string[],
  "keyword_stuffing_warnings": string[],
  "weak_or_repetitive_notes": string[],
  "llm_readability_tips": string[],
  "recommended_schema": string[],
  "faqs": [{ "question": string, "answer": string }],
  "fact_check_notes": string[]
}`,
      user: `Title: ${body.title || ""}
Category: ${body.category || "General"}
Target Keywords: ${(body.keywords || []).join(", ") || "None"}
Article Content:
${(body.fullContentText || "").slice(0, MAX_INPUT_CHARS)}`,
    };
  }

  if (op === "outline") {
    return {
      maxTokens: 1200,
      system: `You are an editorial planner for ${site}. ${guardrails}
Return JSON: { "title": string, "headings": string[], "body_markdown": string, "fact_check_notes": string[] }`,
      user: `Topic: ${(body.topic || "").slice(0, 1500)}
Category: ${body.category || "General"}
Audience: ${body.targetAudience || "General readers"}
Keywords: ${(body.keywords || []).join(", ") || "None"}`,
    };
  }

  if (op === "titles") {
    return {
      maxTokens: 600,
      system: `You are a headline editor for ${site}. ${guardrails}
Return JSON: { "titles": string[], "fact_check_notes": string[] }`,
      user: `Topic: ${(body.topic || body.title || "").slice(0, 1500)}
Keywords: ${(body.keywords || []).join(", ") || "None"}`,
    };
  }

  if (op === "intro_conclusion") {
    return {
      maxTokens: 900,
      system: `You are an editorial writer for ${site}. ${guardrails}
Return JSON: { "introduction": string, "conclusion": string, "fact_check_notes": string[] }`,
      user: `Title: ${body.title || body.topic || ""}
Content Summary: ${(body.fullContentText || body.topic || "").slice(0, 4000)}`,
    };
  }

  if (op === "faqs") {
    return {
      maxTokens: 1000,
      system: `You are an AEO & FAQ writer for ${site}. ${guardrails}
Return JSON: { "faqs": [{ "question": string, "answer": string }], "fact_check_notes": string[] }`,
      user: `Title: ${body.title || body.topic || ""}
Content: ${(body.fullContentText || body.topic || "").slice(0, 5000)}`,
    };
  }

  const wordGuide =
    body.length === "short" ? "450-650 words" : body.length === "long" ? "1200-1500 words" : "800-1000 words";

  return {
    maxTokens: MAX_OUTPUT_TOKENS,
    system: `You are an expert editorial and SEO writer for ${site}. ${guardrails}
Return JSON:
{
  "title": string,
  "excerpt": string (max 180 chars),
  "headings": string[],
  "body_markdown": string (well-structured Markdown with H2/H3 headings, paragraphs, bullet lists, and clear takeaways; no H1 at top),
  "seo_title": string (max 60 chars),
  "meta_description": string (max 155 chars),
  "keywords": string[],
  "faqs": [{ "question": string, "answer": string }],
  "fact_check_notes": string[]
}`,
    user: `Write an original, helpful blog article draft.
Topic: ${(body.topic || "").slice(0, 2000)}
Category: ${body.category || "General"}
Target Audience: ${body.targetAudience || "General readers"}
Focus Keywords: ${(body.keywords || []).join(", ") || "None"}
Desired Length: ${wordGuide}
Tone: ${body.tone || "Warm, authoritative, clear"}`,
  };
}

function parseJsonResponseText(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const stripped = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    : trimmed;
  return JSON.parse(stripped);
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

    const { data: canCreate } = await callerClient.rpc("has_blog_permission", { p_perm: "create_articles" });
    const { data: canEditOwn } = await callerClient.rpc("has_blog_permission", { p_perm: "edit_own_articles" });
    const { data: canEditAll } = await callerClient.rpc("has_blog_permission", { p_perm: "edit_all_articles" });

    if (!canCreate && !canEditOwn && !canEditAll) {
      return jsonResponse({ error: "Not authorized for blog AI assistance" }, 403);
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const body = (await req.json()) as AiAssistRequest;
    const operation: AiOperation = body.operation || "generate_article";

    // Resolve the current user's personal BYOK credential (never another user's!)
    const credQuery = adminClient
      .from("user_ai_credentials")
      .select("provider_id, selected_model, is_default, encrypted_api_key, encryption_iv, connection_status")
      .eq("user_id", user.id);

    const { data: userCreds, error: credErr } = await credQuery;
    if (credErr) throw credErr;

    const chosenCred =
      (body.providerId && (userCreds || []).find((c) => c.provider_id === body.providerId)) ||
      (userCreds || []).find((c) => c.is_default) ||
      (userCreds || [])[0] ||
      null;

    if (operation === "status") {
      if (!chosenCred || !isValidProviderId(chosenCred.provider_id)) {
        return jsonResponse({
          configured: false,
          available: false,
          providerId: null,
          providerName: null,
          selectedModel: null,
          recommendedFreeProvider: "groq",
        });
      }

      const { data: setting } = await adminClient
        .from("ai_provider_settings")
        .select("display_name, is_enabled")
        .eq("provider_id", chosenCred.provider_id)
        .maybeSingle();

      return jsonResponse({
        configured: true,
        available: Boolean(setting?.is_enabled),
        providerId: chosenCred.provider_id,
        providerName: setting?.display_name || AI_PROVIDER_REGISTRY[chosenCred.provider_id].name,
        selectedModel: chosenCred.selected_model,
        connectionStatus: chosenCred.connection_status,
        recommendedFreeProvider: "groq",
      });
    }

    if (!chosenCred || !isValidProviderId(chosenCred.provider_id)) {
      return jsonResponse(
        {
          error:
            "No personal AI API key configured. Go to Settings → AI Providers to add your own key (Groq offers a free tier).",
        },
        503
      );
    }

    const providerId: AiProviderId = chosenCred.provider_id;
    const { data: setting } = await adminClient
      .from("ai_provider_settings")
      .select("display_name, is_enabled")
      .eq("provider_id", providerId)
      .maybeSingle();

    if (!setting?.is_enabled) {
      return jsonResponse(
        {
          error: `${setting?.display_name || providerId} is disabled by an administrator. Choose another configured provider in Settings → AI Providers.`,
        },
        403
      );
    }

    // Per-user cooldown to prevent accidental duplicate clicks
    const now = Date.now();
    const lastMs = lastRequestByUser.get(user.id) || 0;
    if (now - lastMs < 2500) {
      return jsonResponse(
        { error: "Please wait a moment before sending another AI request." },
        429,
        { "Retry-After": "3" }
      );
    }
    lastRequestByUser.set(user.id, now);

    const apiKey = await decryptApiKey(
      chosenCred.encrypted_api_key,
      chosenCred.encryption_iv,
      encryptionSecret
    );

    const { system, user: userPrompt, maxTokens } = buildPrompts(operation, body);
    const completion = await runProviderCompletion({
      providerId,
      model: chosenCred.selected_model,
      apiKey,
      systemPrompt: system,
      userPrompt,
      maxTokens,
      jsonMode: true,
    });

    const parsed = parseJsonResponseText(completion.content);

    return jsonResponse({
      operation,
      provider: providerId,
      providerName: setting.display_name,
      modelUsed: completion.modelUsed,
      usage: completion.usage,
      suggestion: parsed,
    });
  } catch (err) {
    if (err instanceof ProviderRequestError) {
      return jsonResponse(
        { error: err.message, retryAfterSeconds: err.retryAfterSeconds },
        err.statusCode,
        err.retryAfterSeconds ? { "Retry-After": String(err.retryAfterSeconds) } : {}
      );
    }
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected AI error" },
      500
    );
  }
});
