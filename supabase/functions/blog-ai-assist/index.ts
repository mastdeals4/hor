// HOR App blog AI assist edge function (shared company credential from Vault)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  AI_PROVIDER_REGISTRY,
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
  | "caption_alt"
  | "polish_article";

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
  articleContext?: Record<string, unknown>;
  siteProfile?: Record<string, unknown>;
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

  if (op === "polish_article") {
    const serializedContext = JSON.stringify(body.articleContext || {}).slice(0, MAX_INPUT_CHARS);
    const serializedProfile = JSON.stringify(body.siteProfile || {}).slice(0, 2500);
    return {
      maxTokens: 2400,
      system: `You are a senior editorial, SEO, and AEO strategist for ${site}. ${guardrails}
CRITICAL SITE BOUNDARY: Suggest internal links ONLY from the provided "siteProfile.relevantUrls". NEVER suggest URLs from another website or invent URLs.
Return ONLY valid JSON with these exact keys:
{
  "writing_polish": {
    "paragraph_updates": [{ "block_id": string, "block_type": string, "original": string, "improved": string, "reason": string }],
    "intro_suggestion": string,
    "conclusion_suggestion": string,
    "tone_summary": string
  },
  "seo_aeo": {
    "primary_keyword": string,
    "secondary_keywords": string[],
    "search_intent": string,
    "seo_title": string,
    "meta_description": string,
    "suggested_slug": string,
    "og_title": string,
    "og_description": string,
    "og_image_recommendation": string,
    "missing_topics": string[],
    "heading_recommendations": string[],
    "aeo_readability_tips": string[]
  },
  "faqs": [{ "question": string, "answer": string, "reason": string }],
  "links_images": {
    "internal_links": [{ "anchor_text": string, "url": string, "reason": string }],
    "external_references": [{ "topic": string, "note": string }],
    "image_suggestions": [{ "block_id": string, "image_url": string, "current_caption": string, "suggested_alt": string, "suggested_caption": string }]
  },
  "fact_check_notes": string[]
}`,
      user: `Analyze and polish this complete structured article without changing the author's core intent.
Site SEO Profile:
${serializedProfile}

Structured Article Context:
${serializedContext}`,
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

// Resolve the shared company credential: chosen provider, else the company
// default. Returns non-secret metadata plus the decrypted key (server-side only).
async function resolveCompanyCredential(
  adminClient: ReturnType<typeof createClient>,
  requestedProviderId?: string
): Promise<
  | { error: string; status: number }
  | { cred: { provider_id: AiProviderId; selected_model: string; connection_status: string }; apiKey: string }
> {
  const query = adminClient
    .from("company_ai_credentials")
    .select("provider_id, selected_model, connection_status, vault_secret_id");
  const { data: creds, error } = await (requestedProviderId
    ? query.eq("provider_id", requestedProviderId)
    : query.eq("is_default", true));
  if (error) throw error;

  const cred = (creds || [])[0] || null;
  if (!cred || !cred.vault_secret_id || !isValidProviderId(cred.provider_id)) {
    return {
      error:
        "No shared company AI key is configured yet. An administrator can add one in Settings → AI Providers (Groq offers a free tier).",
      status: 503,
    };
  }

  const { data: secret, error: secretErr } = await adminClient
    .schema("vault")
    .from("decrypted_secrets")
    .select("decrypted_secret")
    .eq("id", cred.vault_secret_id)
    .maybeSingle();
  if (secretErr) throw secretErr;
  const apiKey = (secret?.decrypted_secret as string | undefined) || null;
  if (!apiKey) {
    return { error: "Stored company API key could not be read from Vault.", status: 500 };
  }

  return { cred: { provider_id: cred.provider_id, selected_model: cred.selected_model, connection_status: cred.connection_status }, apiKey };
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

    // Blog CMS permission check (unchanged)
    const { data: canCreate } = await callerClient.rpc("has_blog_permission", { p_perm: "create_articles" });
    const { data: canEditOwn } = await callerClient.rpc("has_blog_permission", { p_perm: "edit_own_articles" });
    const { data: canEditAll } = await callerClient.rpc("has_blog_permission", { p_perm: "edit_all_articles" });

    if (!canCreate && !canEditOwn && !canEditAll) {
      return jsonResponse({ error: "Not authorized for blog AI assistance" }, 403);
    }

    // Company AI usage permission check (admin or explicitly granted staff)
    const { data: canUseAi, error: permErr } = await callerClient.rpc("can_use_company_ai", {
      p_user_id: user.id,
    });
    if (permErr) throw permErr;
    if (!canUseAi) {
      return jsonResponse(
        { error: "AI usage has not been enabled for your account. Ask an administrator." },
        403
      );
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const body = (await req.json()) as AiAssistRequest;
    const operation: AiOperation = body.operation || "generate_article";

    if (operation === "status") {
      const resolved = await resolveCompanyCredential(adminClient, body.providerId);
      if ("error" in resolved) {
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
        .eq("provider_id", resolved.cred.provider_id)
        .maybeSingle();

      return jsonResponse({
        configured: true,
        available: Boolean(setting?.is_enabled),
        providerId: resolved.cred.provider_id,
        providerName:
          setting?.display_name || AI_PROVIDER_REGISTRY[resolved.cred.provider_id].name,
        selectedModel: resolved.cred.selected_model,
        connectionStatus: resolved.cred.connection_status,
        recommendedFreeProvider: "groq",
      });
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

    const resolved = await resolveCompanyCredential(adminClient, body.providerId);
    if ("error" in resolved) {
      return jsonResponse({ error: resolved.error }, resolved.status);
    }

    const providerId: AiProviderId = resolved.cred.provider_id;
    const { data: setting } = await adminClient
      .from("ai_provider_settings")
      .select("display_name, is_enabled")
      .eq("provider_id", providerId)
      .maybeSingle();

    if (!setting?.is_enabled) {
      return jsonResponse(
        {
          error: `${setting?.display_name || providerId} is disabled by an administrator. An administrator can choose another provider in Settings → AI Providers.`,
        },
        403
      );
    }

    const { system, user: userPrompt, maxTokens } = buildPrompts(operation, body);
    const completion = await runProviderCompletion({
      providerId,
      model: resolved.cred.selected_model,
      apiKey: resolved.apiKey,
      systemPrompt: system,
      userPrompt,
      maxTokens,
      jsonMode: true,
    });

    // Log usage (best-effort; failures must not break the response)
    await adminClient.from("company_ai_usage").insert({
      user_id: user.id,
      provider_id: providerId,
      model: completion.modelUsed,
      operation,
      success: true,
      prompt_tokens: completion.usage.promptTokens ?? null,
      completion_tokens: completion.usage.completionTokens ?? null,
      total_tokens: completion.usage.totalTokens ?? null,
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
