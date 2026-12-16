import { getSessionWithRetry } from '../lib/supabase';
import type { AiProviderId, CompanyAiProviderStatus } from '../lib/aiProvidersCatalog';

async function callAiCredentialsEdge<T>(payload: Record<string, unknown>): Promise<T> {
  const session = await getSessionWithRetry();
  if (!session?.access_token) {
    throw new Error('Not authenticated. Please sign in again.');
  }

  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: text || res.statusText };
  }
  if (!res.ok) {
    throw new Error(
      (typeof json.error === 'string' && json.error) ||
        `AI credentials request failed (${res.status}).`
    );
  }
  return json as T;
}

export async function listCompanyAiProviders(): Promise<{
  providers: CompanyAiProviderStatus[];
}> {
  return callAiCredentialsEdge({ action: 'list' });
}

export async function saveCompanyAiCredential(params: {
  providerId: AiProviderId;
  model: string;
  apiKey: string;
  isDefault: boolean;
  billingAcknowledged: boolean;
}): Promise<{
  providers: CompanyAiProviderStatus[];
  testResult: { status: 'connected' | 'failed'; error: string | null };
}> {
  return callAiCredentialsEdge({ action: 'save', ...params });
}

export async function testCompanyAiCredential(params: {
  providerId: AiProviderId;
  model: string;
  apiKey?: string;
}): Promise<{
  status: 'connected' | 'failed';
  error: string | null;
  providers?: CompanyAiProviderStatus[];
}> {
  return callAiCredentialsEdge({ action: 'test', ...params });
}

export async function setDefaultCompanyAiProvider(
  providerId: AiProviderId
): Promise<{ providers: CompanyAiProviderStatus[] }> {
  return callAiCredentialsEdge({ action: 'set_default', providerId });
}

export async function updateCompanyAiModel(
  providerId: AiProviderId,
  model: string
): Promise<{ providers: CompanyAiProviderStatus[] }> {
  return callAiCredentialsEdge({ action: 'update_model', providerId, model });
}

export async function deleteCompanyAiCredential(
  providerId: AiProviderId
): Promise<{ providers: CompanyAiProviderStatus[] }> {
  return callAiCredentialsEdge({ action: 'delete', providerId });
}

export async function adminToggleCompanyAiProvider(
  providerId: AiProviderId,
  isEnabled: boolean
): Promise<{ providers: CompanyAiProviderStatus[] }> {
  return callAiCredentialsEdge({
    action: 'admin_toggle_provider',
    providerId,
    isEnabled,
  });
}

export interface AiStaffPermissionRow {
  user_id: string;
  email: string;
  display_name: string | null;
  username?: string | null;
  role: string;
  can_use_ai: boolean;
  granted_at: string | null;
  updated_at: string | null;
}

export async function listStaffAiPermissions(): Promise<{
  permissions: AiStaffPermissionRow[];
}> {
  return callAiCredentialsEdge({ action: 'list_staff_permissions' });
}

export async function setStaffAiPermission(
  userId: string,
  canUseAi: boolean
): Promise<{ success: boolean }> {
  return callAiCredentialsEdge({
    action: 'set_staff_permission',
    userId,
    canUseAi,
  });
}
