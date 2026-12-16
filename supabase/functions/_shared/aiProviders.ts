export type AiProviderId =
  | "groq"
  | "gemini"
  | "openai"
  | "anthropic"
  | "mistral"
  | "openrouter";

export interface ProviderModelSpec {
  id: string;
  label: string;
  isFreeOption?: boolean;
  maxContextTokens: number;
}

export interface ProviderDefinition {
  id: AiProviderId;
  name: string;
  models: ProviderModelSpec[];
  defaultModel: string;
}

// Validated, SSRF-safe provider registry (fixed official HTTPS API endpoints only)
export const AI_PROVIDER_REGISTRY: Record<AiProviderId, ProviderDefinition> = {
  groq: {
    id: "groq",
    name: "Groq",
    defaultModel: "openai/gpt-oss-120b",
    models: [
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B (Free Tier)", isFreeOption: true, maxContextTokens: 131072 },
      { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B (Free Tier)", isFreeOption: true, maxContextTokens: 131072 },
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile", isFreeOption: true, maxContextTokens: 131072 },
    ],
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", isFreeOption: true, maxContextTokens: 1048576 },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", maxContextTokens: 1048576 },
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash", isFreeOption: true, maxContextTokens: 1048576 },
    ],
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    defaultModel: "gpt-4o-mini",
    models: [
      { id: "gpt-4o-mini", label: "GPT-4o mini", maxContextTokens: 128000 },
      { id: "gpt-4o", label: "GPT-4o", maxContextTokens: 128000 },
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini", maxContextTokens: 1047576 },
    ],
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic Claude",
    defaultModel: "claude-3-5-haiku-latest",
    models: [
      { id: "claude-3-5-haiku-latest", label: "Claude 3.5 Haiku", maxContextTokens: 200000 },
      { id: "claude-3-7-sonnet-latest", label: "Claude 3.7 Sonnet", maxContextTokens: 200000 },
      { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4", maxContextTokens: 200000 },
    ],
  },
  mistral: {
    id: "mistral",
    name: "Mistral",
    defaultModel: "mistral-small-latest",
    models: [
      { id: "mistral-small-latest", label: "Mistral Small", isFreeOption: true, maxContextTokens: 32000 },
      { id: "mistral-medium-latest", label: "Mistral Medium", maxContextTokens: 128000 },
      { id: "mistral-large-latest", label: "Mistral Large", maxContextTokens: 128000 },
    ],
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    models: [
      { id: "meta-llama/llama-3.3-70b-instruct:free", label: "Llama 3.3 70B (Free)", isFreeOption: true, maxContextTokens: 131072 },
      { id: "openai/gpt-4o-mini", label: "OpenAI GPT-4o mini (via OpenRouter)", maxContextTokens: 128000 },
      { id: "anthropic/claude-3.5-haiku", label: "Anthropic Claude 3.5 Haiku (via OpenRouter)", maxContextTokens: 200000 },
    ],
  },
};

export function isValidProviderId(id: string): id is AiProviderId {
  return id in AI_PROVIDER_REGISTRY;
}

export function isValidModelForProvider(providerId: AiProviderId, modelId: string): boolean {
  return AI_PROVIDER_REGISTRY[providerId].models.some((m) => m.id === modelId);
}

// ─────────────────────────────────────────────────────
// AES-256-GCM Credential Encryption (Web Crypto)
// ─────────────────────────────────────────────────────
async function deriveAesKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder().encode(secret);
  const hash = await crypto.subtle.digest("SHA-256", enc);
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function encryptApiKey(
  plaintextKey: string,
  encryptionSecret: string
): Promise<{ encrypted_api_key: string; encryption_iv: string; key_last4: string }> {
  if (!encryptionSecret || encryptionSecret.trim().length < 16) {
    throw new Error("AI_CREDENTIALS_ENCRYPTION_KEY is missing or too short on the server.");
  }
  const key = await deriveAesKey(encryptionSecret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintextKey.trim());
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  const trimmed = plaintextKey.trim();
  const key_last4 = trimmed.slice(-4);
  return {
    encrypted_api_key: toBase64(new Uint8Array(cipherBuf)),
    encryption_iv: toBase64(iv),
    key_last4,
  };
}

export async function decryptApiKey(
  encrypted_api_key: string,
  encryption_iv: string,
  encryptionSecret: string
): Promise<string> {
  if (!encryptionSecret || encryptionSecret.trim().length < 16) {
    throw new Error("AI_CREDENTIALS_ENCRYPTION_KEY is not configured on the server.");
  }
  const key = await deriveAesKey(encryptionSecret);
  const iv = fromBase64(encryption_iv);
  const cipher = fromBase64(encrypted_api_key);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return new TextDecoder().decode(plainBuf);
}

// ─────────────────────────────────────────────────────
// Standardized Provider Adapter Interface
// ─────────────────────────────────────────────────────
export interface AiTokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface AiCompletionResult {
  content: string;
  providerId: AiProviderId;
  modelUsed: string;
  usage: AiTokenUsage;
}

export class ProviderRequestError extends Error {
  statusCode: number;
  retryAfterSeconds?: number;
  constructor(message: string, statusCode: number, retryAfterSeconds?: number) {
    super(message);
    this.name = "ProviderRequestError";
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const REQUEST_TIMEOUT_MS = 25000;

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ProviderRequestError("AI provider request timed out.", 504);
    }
    throw new ProviderRequestError("Unable to reach AI provider.", 502);
  } finally {
    clearTimeout(timer);
  }
}

function handleErrorResponse(providerName: string, resp: Response, bodyText: string): never {
  if (resp.status === 401 || resp.status === 403) {
    throw new ProviderRequestError(
      `${providerName} rejected the API key (invalid, expired, or revoked). Please check your key in Settings → AI Providers.`,
      401
    );
  }
  if (resp.status === 429) {
    const retryAfter = Number.parseInt(resp.headers.get("retry-after") || "30", 10) || 30;
    const isQuota = /quota|insufficient_quota|credit|billing/i.test(bodyText);
    throw new ProviderRequestError(
      isQuota
        ? `${providerName} quota or credits exhausted. Request stopped (no automatic paid fallback).`
        : `${providerName} rate limit reached. Please wait ${retryAfter}s before retrying.`,
      429,
      retryAfter
    );
  }
  if (resp.status >= 500) {
    throw new ProviderRequestError(`${providerName} service is temporarily unavailable (${resp.status}).`, 503);
  }
  throw new ProviderRequestError(`${providerName} error (${resp.status}): ${bodyText.slice(0, 180)}`, 400);
}

async function callOpenAiCompatible(
  url: string,
  apiKey: string,
  providerName: string,
  providerId: AiProviderId,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number,
  jsonMode: boolean,
  extraHeaders: Record<string, string> = {}
): Promise<AiCompletionResult> {
  const payload: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.6,
    max_tokens: maxTokens,
  };
  if (jsonMode && providerId !== "openrouter") {
    payload.response_format = { type: "json_object" };
  }

  const resp = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    handleErrorResponse(providerName, resp, await resp.text());
  }

  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content || "";
  if (!content) {
    throw new ProviderRequestError(`${providerName} returned an empty response.`, 502);
  }

  return {
    content,
    providerId,
    modelUsed: model,
    usage: {
      promptTokens: data?.usage?.prompt_tokens,
      completionTokens: data?.usage?.completion_tokens,
      totalTokens: data?.usage?.total_tokens,
    },
  };
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number,
  jsonMode: boolean
): Promise<AiCompletionResult> {
  const safeModel = encodeURIComponent(model);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.6,
        maxOutputTokens: maxTokens,
        ...(jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });

  if (!resp.ok) {
    handleErrorResponse("Google Gemini", resp, await resp.text());
  }

  const data = await resp.json();
  const content = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  if (!content) {
    throw new ProviderRequestError("Google Gemini returned an empty response.", 502);
  }

  return {
    content,
    providerId: "gemini",
    modelUsed: model,
    usage: {
      promptTokens: data?.usageMetadata?.promptTokenCount,
      completionTokens: data?.usageMetadata?.candidatesTokenCount,
      totalTokens: data?.usageMetadata?.totalTokenCount,
    },
  };
}

async function callAnthropic(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number
): Promise<AiCompletionResult> {
  const resp = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
  });

  if (!resp.ok) {
    handleErrorResponse("Anthropic Claude", resp, await resp.text());
  }

  const data = await resp.json();
  const content = data?.content?.[0]?.text || "";
  if (!content) {
    throw new ProviderRequestError("Anthropic Claude returned an empty response.", 502);
  }

  return {
    content,
    providerId: "anthropic",
    modelUsed: model,
    usage: {
      promptTokens: data?.usage?.input_tokens,
      completionTokens: data?.usage?.output_tokens,
      totalTokens:
        (data?.usage?.input_tokens || 0) + (data?.usage?.output_tokens || 0) || undefined,
    },
  };
}

export async function runProviderCompletion(params: {
  providerId: AiProviderId;
  model: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  jsonMode?: boolean;
}): Promise<AiCompletionResult> {
  const { providerId, model, apiKey, systemPrompt, userPrompt, maxTokens, jsonMode = true } = params;

  switch (providerId) {
    case "groq":
      return callOpenAiCompatible(
        "https://api.groq.com/openai/v1/chat/completions",
        apiKey,
        "Groq",
        "groq",
        model,
        systemPrompt,
        userPrompt,
        maxTokens,
        jsonMode
      );
    case "openai":
      return callOpenAiCompatible(
        "https://api.openai.com/v1/chat/completions",
        apiKey,
        "OpenAI",
        "openai",
        model,
        systemPrompt,
        userPrompt,
        maxTokens,
        jsonMode
      );
    case "mistral":
      return callOpenAiCompatible(
        "https://api.mistral.ai/v1/chat/completions",
        apiKey,
        "Mistral",
        "mistral",
        model,
        systemPrompt,
        userPrompt,
        maxTokens,
        jsonMode
      );
    case "openrouter":
      return callOpenAiCompatible(
        "https://openrouter.ai/api/v1/chat/completions",
        apiKey,
        "OpenRouter",
        "openrouter",
        model,
        systemPrompt,
        userPrompt,
        maxTokens,
        jsonMode,
        { "X-Title": "HOR App Blog CMS" }
      );
    case "gemini":
      return callGemini(apiKey, model, systemPrompt, userPrompt, maxTokens, jsonMode);
    case "anthropic":
      return callAnthropic(apiKey, model, systemPrompt, userPrompt, maxTokens);
  }
}

export async function testProviderConnection(
  providerId: AiProviderId,
  model: string,
  apiKey: string
): Promise<AiCompletionResult> {
  return runProviderCompletion({
    providerId,
    model,
    apiKey,
    systemPrompt: "Respond with OK.",
    userPrompt: "Ping",
    maxTokens: 16,
    jsonMode: false,
  });
}
