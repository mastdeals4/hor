import { getSessionWithRetry } from '../lib/supabase';
import type { AiProviderId, CompanyAiProviderStatus } from '../lib/aiProvidersCatalog';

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
  full_name: string | null;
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
