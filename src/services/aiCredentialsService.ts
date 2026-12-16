import { getSessionWithRetry } from '../lib/supabase';
import type { AiProviderId, UserAiProviderStatus } from '../lib/aiProvidersCatalog';

async function callAiCredentialsEdge(payload: Record<string, unknown>) {
  const session = await getSessionWithRetry();
  if (!session?.access_token) {
    throw new Error('Not authenticated. Please sign in again.');
  }

  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  });

  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error || 'AI credentials request failed.');
  }
  return json;
}

export async function listMyAiProviders(): Promise<{
  providers: UserAiProviderStatus[];
  encryptionConfigured: boolean;
}> {
  return callAiCredentialsEdge({ action: 'list' });
}

export async function saveMyAiCredential(params: {
  providerId: AiProviderId;
  model: string;
  apiKey: string;
  isDefault: boolean;
  billingAcknowledged: boolean;
}): Promise<{
  providers: UserAiProviderStatus[];
  testResult: { status: 'connected' | 'failed'; error: string | null };
}> {
  return callAiCredentialsEdge({ action: 'save', ...params });
}

export async function testMyAiCredential(params: {
  providerId: AiProviderId;
  model: string;
  apiKey?: string;
}): Promise<{
  status: 'connected' | 'failed';
  error: string | null;
  providers?: UserAiProviderStatus[];
}> {
  return callAiCredentialsEdge({ action: 'test', ...params });
}

export async function setDefaultAiProvider(
  providerId: AiProviderId
): Promise<{ providers: UserAiProviderStatus[] }> {
  return callAiCredentialsEdge({ action: 'set_default', providerId });
}

export async function updateMyAiModel(
  providerId: AiProviderId,
  model: string
): Promise<{ providers: UserAiProviderStatus[] }> {
  return callAiCredentialsEdge({ action: 'update_model', providerId, model });
}

export async function deleteMyAiCredential(
  providerId: AiProviderId
): Promise<{ providers: UserAiProviderStatus[] }> {
  return callAiCredentialsEdge({ action: 'delete', providerId });
}

export async function adminToggleAiProvider(
  providerId: AiProviderId,
  isEnabled: boolean
): Promise<{ providers: UserAiProviderStatus[] }> {
  return callAiCredentialsEdge({
    action: 'admin_toggle_provider',
    providerId,
    isEnabled,
  });
}
