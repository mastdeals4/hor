import { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  ExternalLink,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Star,
  Trash2,
  RefreshCw,
  Shield,
  Info,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import {
  AI_PROVIDERS_CATALOG,
  type AiProviderId,
  type UserAiProviderStatus,
} from '../../lib/aiProvidersCatalog';
import {
  adminToggleAiProvider,
  deleteMyAiCredential,
  listMyAiProviders,
  saveMyAiCredential,
  setDefaultAiProvider,
  testMyAiCredential,
  updateMyAiModel,
} from '../../services/aiCredentialsService';

export default function AiProvidersTab() {
  const { isAdmin } = useAuth();
  const toast = useToast();

  const [providers, setProviders] = useState<UserAiProviderStatus[]>([]);
  const [encryptionConfigured, setEncryptionConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Transient form state — cleared immediately after save
  const [editingKeyFor, setEditingKeyFor] = useState<AiProviderId | null>(null);
  const [keyDrafts, setKeyDrafts] = useState<Partial<Record<AiProviderId, string>>>({});
  const [modelDrafts, setModelDrafts] = useState<Partial<Record<AiProviderId, string>>>({});
  const [ackDrafts, setAckDrafts] = useState<Partial<Record<AiProviderId, boolean>>>({});
  const [busyProvider, setBusyProvider] = useState<AiProviderId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AiProviderId | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listMyAiProviders();
      setProviders(res.providers);
      setEncryptionConfigured(res.encryptionConfigured);
      const nextModels: Partial<Record<AiProviderId, string>> = {};
      const nextAcks: Partial<Record<AiProviderId, boolean>> = {};
      res.providers.forEach((p) => {
        nextModels[p.provider_id] = p.selected_model;
        nextAcks[p.provider_id] = p.billing_acknowledged;
      });
      setModelDrafts(nextModels);
      setAckDrafts(nextAcks);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load AI provider settings. Ensure the AI migration and Edge Function are deployed.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (p: UserAiProviderStatus) => {
    const pid = p.provider_id;
    const rawKey = (keyDrafts[pid] || '').trim();
    if (!rawKey) {
      toast.error('Please enter your API key.');
      return;
    }
    const ack = Boolean(ackDrafts[pid]);
    if (p.requires_billing_warning && !ack) {
      toast.error('Please acknowledge the provider billing notice before saving.');
      return;
    }

    setBusyProvider(pid);
    try {
      const res = await saveMyAiCredential({
        providerId: pid,
        model: modelDrafts[pid] || AI_PROVIDERS_CATALOG[pid].defaultModel,
        apiKey: rawKey,
        isDefault: p.is_default,
        billingAcknowledged: ack,
      });
      // Immediately wipe plaintext key from React state
      setKeyDrafts((prev) => {
        const copy = { ...prev };
        delete copy[pid];
        return copy;
      });
      setEditingKeyFor(null);
      setProviders(res.providers);
      if (res.testResult.status === 'connected') {
        toast.success(`${p.display_name} key encrypted, saved, and connected.`);
      } else {
        toast.warning(
          `${p.display_name} key saved, but connection test failed: ${res.testResult.error || 'Check key'}`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save API key');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleTest = async (p: UserAiProviderStatus) => {
    const pid = p.provider_id;
    const rawKey = (keyDrafts[pid] || '').trim();
    if (!rawKey && !p.configured) {
      toast.error('Enter an API key first to test the connection.');
      return;
    }
    setBusyProvider(pid);
    try {
      const res = await testMyAiCredential({
        providerId: pid,
        model: modelDrafts[pid] || p.selected_model,
        apiKey: rawKey || undefined,
      });
      if (res.providers) setProviders(res.providers);
      if (res.status === 'connected') {
        toast.success(`${p.display_name} connection verified!`);
      } else {
        toast.error(res.error || `${p.display_name} connection test failed.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Connection test failed');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleModelChange = async (p: UserAiProviderStatus, nextModel: string) => {
    const pid = p.provider_id;
    setModelDrafts((prev) => ({ ...prev, [pid]: nextModel }));
    if (!p.configured) return;
    setBusyProvider(pid);
    try {
      const res = await updateMyAiModel(pid, nextModel);
      setProviders(res.providers);
      toast.success(`Default model for ${p.display_name} updated.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update model');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSetDefault = async (pid: AiProviderId) => {
    setBusyProvider(pid);
    try {
      const res = await setDefaultAiProvider(pid);
      setProviders(res.providers);
      toast.success(`${AI_PROVIDERS_CATALOG[pid].name} set as your default AI provider.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to set default provider');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const pid = deleteTarget;
    setBusyProvider(pid);
    try {
      const res = await deleteMyAiCredential(pid);
      setProviders(res.providers);
      setKeyDrafts((prev) => {
        const copy = { ...prev };
        delete copy[pid];
        return copy;
      });
      setEditingKeyFor(null);
      toast.success(`${AI_PROVIDERS_CATALOG[pid].name} key removed.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove key');
    } finally {
      setBusyProvider(null);
      setDeleteTarget(null);
    }
  };

  const handleAdminToggle = async (p: UserAiProviderStatus) => {
    setBusyProvider(p.provider_id);
    try {
      const res = await adminToggleAiProvider(p.provider_id, !p.is_enabled);
      setProviders(res.providers);
      toast.success(
        `${p.display_name} ${!p.is_enabled ? 'enabled' : 'disabled'} globally.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update provider');
    } finally {
      setBusyProvider(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl space-y-4">
      {/* Security & BYOK Billing Notice */}
      <div className="card bg-primary-50/40 border-primary-100 space-y-2">
        <div className="flex items-start gap-2.5">
          <Shield className="w-4 h-4 text-primary-700 shrink-0 mt-0.5" />
          <div className="text-xs text-neutral-700 space-y-1">
            <p className="font-semibold text-neutral-900">
              Personal API Keys (Bring Your Own Key — AES-256-GCM Encrypted)
            </p>
            <p className="text-neutral-600">
              Your API keys are encrypted server-side and scoped strictly to your own user
              account. Administrators and other users cannot view or use your personal API
              keys. <strong>Groq</strong> is recommended as an initial free-tier option.
            </p>
            <p className="text-[11px] text-neutral-500 flex items-start gap-1 pt-0.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary-600" />
              Some providers offer free quotas while others charge per token. Each user&apos;s
              API usage is billed directly by that provider to their own account; HOR App never
              charges for external AI usage and never switches providers or free-to-paid models
              automatically.
            </p>
          </div>
        </div>
      </div>

      {!encryptionConfigured && (
        <div className="flex items-start gap-2 bg-warning-50 border border-warning-200 text-warning-800 text-xs rounded-lg px-3 py-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Server secret <code>AI_CREDENTIALS_ENCRYPTION_KEY</code> is not configured in
            Supabase Edge Function Secrets yet. Saving keys will remain disabled until an
            administrator sets it.
          </span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 bg-error-50 border border-error-200 text-error-700 text-xs rounded-lg px-3 py-2.5">
          <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providers.map((p) => {
          const catalog = AI_PROVIDERS_CATALOG[p.provider_id];
          if (!catalog) return null;
          const isEditingKey = editingKeyFor === p.provider_id || !p.configured;
          const isBusy = busyProvider === p.provider_id;

          return (
            <div
              key={p.provider_id}
              className={`card flex flex-col justify-between space-y-3 ${
                !p.is_enabled ? 'opacity-65 bg-neutral-50' : ''
              }`}
            >
              <div className="space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold text-neutral-900">{p.display_name}</h3>
                      {catalog.recommendedFree && (
                        <span className="badge bg-success-100 text-success-700">
                          Recommended Free
                        </span>
                      )}
                      {p.is_default && (
                        <span className="badge bg-primary-100 text-primary-700">
                          <Star className="w-2.5 h-2.5 mr-0.5 fill-current" /> Default
                        </span>
                      )}
                    </div>
                    <a
                      href={catalog.docsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-primary-700 hover:underline mt-0.5"
                    >
                      Get API Key <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* Status & Admin Toggle */}
                  <div className="flex flex-col items-end gap-1">
                    {p.configured ? (
                      p.connection_status === 'connected' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success-700">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                        </span>
                      ) : p.connection_status === 'failed' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-error-600">
                          <XCircle className="w-3.5 h-3.5" /> Failed
                        </span>
                      ) : (
                        <span className="text-[11px] text-neutral-500">Untested</span>
                      )
                    ) : (
                      <span className="text-[11px] text-neutral-400">Not configured</span>
                    )}

                    {isAdmin && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAdminToggle(p)}
                        className="text-[10px] text-neutral-500 hover:text-neutral-800 underline"
                      >
                        {p.is_enabled ? 'Disable globally' : 'Enable globally'}
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-[11px] text-neutral-500">{catalog.keyInstructions}</p>

                {/* Model Selector */}
                <div>
                  <label className="label">Model</label>
                  <select
                    className="input"
                    disabled={!p.is_enabled || isBusy}
                    value={modelDrafts[p.provider_id] || catalog.defaultModel}
                    onChange={(e) => void handleModelChange(p, e.target.value)}
                  >
                    {catalog.models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* API Key Input or Masked Display */}
                {p.configured && !isEditingKey ? (
                  <div className="flex items-center justify-between bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2 text-xs text-neutral-700">
                      <KeyRound className="w-3.5 h-3.5 text-neutral-400" />
                      <span className="font-mono">••••••••{p.key_last4 || '****'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!p.is_enabled || isBusy}
                        onClick={() => setEditingKeyFor(p.provider_id)}
                        className="text-[11px] font-medium text-primary-700 hover:underline"
                      >
                        Change key
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(p.provider_id)}
                        className="text-neutral-400 hover:text-error-600"
                        title="Remove key"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="label">
                      {p.configured ? 'New API Key (replaces saved key)' : 'Personal API Key'}
                    </label>
                    <input
                      type="password"
                      autoComplete="off"
                      disabled={!p.is_enabled || isBusy}
                      value={keyDrafts[p.provider_id] || ''}
                      onChange={(e) =>
                        setKeyDrafts((prev) => ({
                          ...prev,
                          [p.provider_id]: e.target.value,
                        }))
                      }
                      placeholder={`Paste your ${p.display_name} API key...`}
                      className="input font-mono"
                    />
                    {p.configured && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKeyFor(null);
                          setKeyDrafts((prev) => {
                            const copy = { ...prev };
                            delete copy[p.provider_id];
                            return copy;
                          });
                        }}
                        className="text-[11px] text-neutral-500 hover:underline"
                      >
                        Cancel key change
                      </button>
                    )}
                  </div>
                )}

                {/* Billing Warning Acknowledgement */}
                {p.requires_billing_warning && isEditingKey && (
                  <label className="flex items-start gap-2 bg-warning-50/70 border border-warning-200 rounded-lg p-2.5 text-[11px] text-warning-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(ackDrafts[p.provider_id])}
                      onChange={(e) =>
                        setAckDrafts((prev) => ({
                          ...prev,
                          [p.provider_id]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 rounded text-primary-600 focus:ring-primary-500"
                    />
                    <span>{catalog.billingNote}</span>
                  </label>
                )}

                {p.last_error && p.connection_status === 'failed' && (
                  <p className="text-[11px] text-error-600 bg-error-50 rounded-lg px-2.5 py-1.5">
                    {p.last_error}
                  </p>
                )}
              </div>

              {/* Footer Actions */}
              <div className="pt-2 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!p.is_enabled || isBusy}
                    onClick={() => void handleTest(p)}
                    className="btn-secondary text-xs disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`} />
                    Test Connection
                  </button>
                  {isEditingKey && (
                    <button
                      type="button"
                      disabled={!p.is_enabled || !encryptionConfigured || isBusy}
                      onClick={() => void handleSave(p)}
                      className="btn-primary text-xs disabled:opacity-50"
                    >
                      Save Key
                    </button>
                  )}
                </div>

                {p.configured && !p.is_default && p.is_enabled && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSetDefault(p.provider_id)}
                    className="text-[11px] font-medium text-primary-700 hover:underline"
                  >
                    Set as Default
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="Remove API Key"
        message={`Remove your saved ${deleteTarget ? AI_PROVIDERS_CATALOG[deleteTarget].name : ''} API key?`}
        warning="AI features using this provider will stop until you save a new key."
        confirmLabel="Remove Key"
        variant="danger"
      />
    </div>
  );
}
