export type AiProviderId =
  | 'groq'
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'mistral'
  | 'openrouter';

export interface AiProviderModelOption {
  id: string;
  label: string;
  isFreeOption?: boolean;
}

export interface AiProviderCatalogItem {
  id: AiProviderId;
  name: string;
  recommendedFree?: boolean;
  docsUrl: string;
  keyInstructions: string;
  billingNote: string;
  models: AiProviderModelOption[];
  defaultModel: string;
}

export const AI_PROVIDERS_CATALOG: Record<AiProviderId, AiProviderCatalogItem> = {
  groq: {
    id: 'groq',
    name: 'Groq',
    recommendedFree: true,
    docsUrl: 'https://console.groq.com/keys',
    keyInstructions: 'Sign in at Groq Console → API Keys → Create API Key (free tier available).',
    billingNote:
      'Groq offers a free tier with rate limits. No billing is enabled unless you upgrade your own Groq account.',
    defaultModel: 'openai/gpt-oss-120b',
    models: [
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (Free Tier)', isFreeOption: true },
      { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (Free Tier)', isFreeOption: true },
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile', isFreeOption: true },
    ],
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    docsUrl: 'https://aistudio.google.com/apikey',
    keyInstructions: 'Sign in at Google AI Studio → Get API key → Create API key.',
    billingNote:
      'Google AI Studio provides a free tier on select models; paid/higher-quota usage is billed to your own Google Cloud account.',
    defaultModel: 'gemini-2.5-flash',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', isFreeOption: true },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash', isFreeOption: true },
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    docsUrl: 'https://platform.openai.com/api-keys',
    keyInstructions: 'Sign in at OpenAI Platform → API Keys → Create new secret key.',
    billingNote:
      'OpenAI API usage is metered and billed directly to your own OpenAI account.',
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
    ],
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    keyInstructions: 'Sign in at Anthropic Console → API Keys → Create Key.',
    billingNote:
      'Anthropic API usage is metered and billed directly to your own Anthropic account.',
    defaultModel: 'claude-3-5-haiku-latest',
    models: [
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku' },
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet' },
      { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4' },
    ],
  },
  mistral: {
    id: 'mistral',
    name: 'Mistral',
    docsUrl: 'https://console.mistral.ai/api-keys',
    keyInstructions: 'Sign in at Mistral Console → API Keys → Create new key.',
    billingNote:
      'Mistral offers a limited free experiment tier; paid usage is billed directly to your own Mistral account.',
    defaultModel: 'mistral-small-latest',
    models: [
      { id: 'mistral-small-latest', label: 'Mistral Small', isFreeOption: true },
      { id: 'mistral-medium-latest', label: 'Mistral Medium' },
      { id: 'mistral-large-latest', label: 'Mistral Large' },
    ],
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    docsUrl: 'https://openrouter.ai/keys',
    keyInstructions: 'Sign in at OpenRouter → Keys → Create Key.',
    billingNote:
      'OpenRouter provides select `:free` models and paid models billed to your own OpenRouter credits.',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    models: [
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (Free)', isFreeOption: true },
      { id: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o mini (via OpenRouter)' },
      { id: 'anthropic/claude-3.5-haiku', label: 'Anthropic Claude 3.5 Haiku (via OpenRouter)' },
    ],
  },
};

export interface CompanyAiProviderStatus {
  provider_id: AiProviderId;
  display_name: string;
  is_enabled: boolean;
  is_free_tier_available: boolean;
  requires_billing_warning: boolean;
  configured: boolean;
  selected_model: string;
  is_default: boolean;
  billing_acknowledged: boolean;
  key_last4: string | null;
  connection_status: 'untested' | 'connected' | 'failed';
  last_tested_at: string | null;
  last_error: string | null;
}
