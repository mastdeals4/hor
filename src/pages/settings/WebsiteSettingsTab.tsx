import { useState, useEffect } from 'react';
import {
  Globe,
  ShoppingCart,
  CheckCircle,
  AlertCircle,
  Phone,
  Share2,
  Sparkles,
  Save,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import {
  DEFAULT_WEBSITE_PUBLIC_SETTINGS,
  isValidSocialUrl,
  validateWebsitePublicSettings,
  type WebsitePublicSettings,
} from '../../lib/websiteSettingsValidation';

type OnOff = 'on' | 'off';

export default function WebsiteSettingsTab() {
  const { user, isAdmin } = useAuth();
  const [shoppingMode, setShoppingMode] = useState<OnOff>('off');
  const [websiteOpen, setWebsiteOpen] = useState<OnOff>('on');
  const [publicSettings, setPublicSettings] = useState<WebsitePublicSettings>(
    DEFAULT_WEBSITE_PUBLIC_SETTINGS
  );
  const [loading, setLoading] = useState(true);
  const [savedKey, setSavedKey] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [publicError, setPublicError] = useState<string>('');
  const [savingPublic, setSavingPublic] = useState(false);
  const [publicSaved, setPublicSaved] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    setPublicError('');

    const [settingsRes, publicRes] = await Promise.all([
      supabase.from('settings').select('key, value').in('key', ['shopping_mode', 'website_open']),
      supabase
        .from('website_public_settings')
        .select('*')
        .eq('id', 'house-of-remedies')
        .maybeSingle(),
    ]);

    if (settingsRes.error) {
      setError(settingsRes.error.message);
    } else {
      const sm = (settingsRes.data || []).find((d) => d.key === 'shopping_mode')?.value;
      const wo = (settingsRes.data || []).find((d) => d.key === 'website_open')?.value;
      if (sm === 'on' || sm === 'off') setShoppingMode(sm);
      if (wo === 'on' || wo === 'off') setWebsiteOpen(wo);
    }

    if (publicRes.error) {
      setPublicError(
        `Public website settings table not ready yet (${publicRes.error.message}). Run the website public settings migration to enable saving.`
      );
    } else if (publicRes.data) {
      setPublicSettings({
        ...DEFAULT_WEBSITE_PUBLIC_SETTINGS,
        ...(publicRes.data as WebsitePublicSettings),
      });
    }

    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const updateSetting = async (key: string, next: OnOff) => {
    setError('');
    const prevShopping = shoppingMode;
    const prevWebsite = websiteOpen;
    if (key === 'shopping_mode') setShoppingMode(next);
    if (key === 'website_open') setWebsiteOpen(next);
    const { error: err } = await supabase
      .from('settings')
      .upsert({ key, value: next, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (err) {
      setError(err.message);
      if (key === 'shopping_mode') setShoppingMode(prevShopping);
      if (key === 'website_open') setWebsiteOpen(prevWebsite);
      return;
    }
    setSavedKey(key);
    setTimeout(() => setSavedKey((s) => (s === key ? '' : s)), 2000);
  };

  const savePublicSettings = async () => {
    if (!isAdmin) return;
    setPublicError('');
    setPublicSaved(false);

    const validationError = validateWebsitePublicSettings(publicSettings);
    if (validationError) {
      setPublicError(validationError);
      return;
    }

    setSavingPublic(true);
    try {
      const { error: upsertErr } = await supabase.from('website_public_settings').upsert(
        {
          id: 'house-of-remedies',
          website_display_name: publicSettings.website_display_name.trim(),
          website_tagline: publicSettings.website_tagline.trim(),
          product_enquiry_phone: publicSettings.product_enquiry_phone.trim(),
          product_whatsapp: publicSettings.product_whatsapp.trim(),
          consultation_phone: publicSettings.consultation_phone.trim(),
          consultation_whatsapp: publicSettings.consultation_whatsapp.trim(),
          public_contact_email: publicSettings.public_contact_email.trim(),
          youtube_url: publicSettings.youtube_url.trim(),
          youtube_enabled:
            publicSettings.youtube_enabled && isValidSocialUrl(publicSettings.youtube_url),
          facebook_url: publicSettings.facebook_url.trim(),
          facebook_enabled:
            publicSettings.facebook_enabled && isValidSocialUrl(publicSettings.facebook_url),
          instagram_url: publicSettings.instagram_url.trim(),
          instagram_enabled:
            publicSettings.instagram_enabled && isValidSocialUrl(publicSettings.instagram_url),
          whatsapp_url: publicSettings.whatsapp_url.trim(),
          whatsapp_enabled:
            publicSettings.whatsapp_enabled && isValidSocialUrl(publicSettings.whatsapp_url),
          updated_by: user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (upsertErr) throw upsertErr;
      setPublicSaved(true);
      setTimeout(() => setPublicSaved(false), 2500);
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Failed to save website settings.');
    } finally {
      setSavingPublic(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl space-y-5">
      {error && (
        <div className="flex items-start gap-2 bg-error-50 border border-error-200 text-error-700 text-xs rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Existing Shopping Mode & Website Status — preserved intact */}
      <div className="card space-y-4">
        <div className="flex items-center gap-2 mb-1">
          <ShoppingCart className="w-4 h-4 text-primary-600" />
          <p className="text-sm font-semibold text-neutral-800">Shopping Mode</p>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <p className="text-xs text-neutral-600">
              Controls whether customers can place orders on the website.
            </p>
            <p className="text-[11px] text-neutral-400 mt-1">
              When <strong>On</strong>, the cart and checkout are enabled. When <strong>Off</strong>,
              the website shows products as catalog-only (no Add to Cart, no checkout).
            </p>
          </div>
          <ToggleRow
            value={shoppingMode}
            onChange={(v) => updateSetting('shopping_mode', v)}
            saved={savedKey === 'shopping_mode'}
          />
        </div>
      </div>

      <div className="card space-y-4">
        <div className="flex items-center gap-2 mb-1">
          <Globe className="w-4 h-4 text-primary-600" />
          <p className="text-sm font-semibold text-neutral-800">Website Status</p>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <p className="text-xs text-neutral-600">
              Master switch for the customer-facing website.
            </p>
            <p className="text-[11px] text-neutral-400 mt-1">
              When <strong>Off</strong>, visitors see a maintenance / &quot;Back soon&quot; page
              instead of the normal site. Use this for planned downtime.
            </p>
          </div>
          <ToggleRow
            value={websiteOpen}
            onChange={(v) => updateSetting('website_open', v)}
            saved={savedKey === 'website_open'}
          />
        </div>
      </div>

      {/* Public Website Branding, Contact & Social Settings */}
      {publicError && (
        <div className="flex items-start gap-2 bg-error-50 border border-error-200 text-error-700 text-xs rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{publicError}</span>
        </div>
      )}

      {/* Website Branding */}
      <div className="card space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary-600" />
          <div>
            <p className="text-sm font-semibold text-neutral-800">Website Branding</p>
            <p className="text-[11px] text-neutral-400">
              Public display identity only — does not affect billing entities or invoices.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="label">Website Display Name *</label>
            <input
              type="text"
              className="input"
              value={publicSettings.website_display_name}
              onChange={(e) =>
                setPublicSettings((prev) => ({ ...prev, website_display_name: e.target.value }))
              }
            />
          </div>
          <div>
            <label className="label">Website Tagline</label>
            <input
              type="text"
              className="input"
              value={publicSettings.website_tagline}
              onChange={(e) =>
                setPublicSettings((prev) => ({ ...prev, website_tagline: e.target.value }))
              }
            />
          </div>
        </div>
      </div>

      {/* Contact and Enquiry Settings */}
      <div className="card space-y-3">
        <div className="flex items-center gap-2">
          <Phone className="w-4 h-4 text-primary-600" />
          <div>
            <p className="text-sm font-semibold text-neutral-800">
              Contact &amp; Enquiry Settings
            </p>
            <p className="text-[11px] text-neutral-400">
              Keep product enquiry and consultation destinations separate.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="label">Product Enquiry Phone *</label>
            <input
              type="text"
              className="input"
              value={publicSettings.product_enquiry_phone}
              onChange={(e) =>
                setPublicSettings((prev) => ({ ...prev, product_enquiry_phone: e.target.value }))
              }
            />
          </div>
          <div>
            <label className="label">Product WhatsApp *</label>
            <input
              type="text"
              className="input"
              value={publicSettings.product_whatsapp}
              onChange={(e) =>
                setPublicSettings((prev) => ({ ...prev, product_whatsapp: e.target.value }))
              }
            />
          </div>
          <div>
            <label className="label">Consultation Phone *</label>
            <input
              type="text"
              className="input"
              value={publicSettings.consultation_phone}
              onChange={(e) =>
                setPublicSettings((prev) => ({ ...prev, consultation_phone: e.target.value }))
              }
            />
          </div>
          <div>
            <label className="label">Consultation WhatsApp *</label>
            <input
              type="text"
              className="input"
              value={publicSettings.consultation_whatsapp}
              onChange={(e) =>
                setPublicSettings((prev) => ({ ...prev, consultation_whatsapp: e.target.value }))
              }
            />
          </div>
          <div className="md:col-span-2">
            <label className="label">Public Contact Email *</label>
            <input
              type="email"
              className="input"
              value={publicSettings.public_contact_email}
              onChange={(e) =>
                setPublicSettings((prev) => ({ ...prev, public_contact_email: e.target.value }))
              }
            />
          </div>
        </div>
      </div>

      {/* Social Media Settings */}
      <div className="card space-y-3">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 text-primary-600" />
          <div>
            <p className="text-sm font-semibold text-neutral-800">Social Media Links</p>
            <p className="text-[11px] text-neutral-400">
              Empty or invalid URLs remain disabled automatically.
            </p>
          </div>
        </div>
        <div className="space-y-2.5">
          {(
            [
              { label: 'YouTube', urlKey: 'youtube_url', enabledKey: 'youtube_enabled', placeholder: 'https://youtube.com/@...' },
              { label: 'Facebook', urlKey: 'facebook_url', enabledKey: 'facebook_enabled', placeholder: 'https://facebook.com/...' },
              { label: 'Instagram', urlKey: 'instagram_url', enabledKey: 'instagram_enabled', placeholder: 'https://instagram.com/...' },
              { label: 'WhatsApp', urlKey: 'whatsapp_url', enabledKey: 'whatsapp_enabled', placeholder: 'https://wa.me/91...' },
            ] as const
          ).map((s) => {
            const urlVal = publicSettings[s.urlKey];
            const isValid = isValidSocialUrl(urlVal);
            const isEnabled = publicSettings[s.enabledKey] && isValid;
            return (
              <div key={s.urlKey} className="flex flex-col sm:flex-row sm:items-center gap-2">
                <span className="w-24 text-xs font-medium text-neutral-700 shrink-0">
                  {s.label}
                </span>
                <input
                  type="url"
                  className="input flex-1"
                  placeholder={s.placeholder}
                  value={urlVal}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    setPublicSettings((prev) => ({
                      ...prev,
                      [s.urlKey]: nextUrl,
                      [s.enabledKey]: isValidSocialUrl(nextUrl) ? prev[s.enabledKey] : false,
                    }));
                  }}
                />
                <button
                  type="button"
                  disabled={!isValid}
                  onClick={() =>
                    setPublicSettings((prev) => ({
                      ...prev,
                      [s.enabledKey]: !prev[s.enabledKey],
                    }))
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 disabled:opacity-40 ${
                    isEnabled
                      ? 'bg-primary-600 text-white'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                  }`}
                >
                  {isEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            );
          })}
        </div>

        <div className="pt-3 border-t border-neutral-100 flex items-center justify-end gap-3">
          {publicSaved && (
            <span className="inline-flex items-center gap-1 text-xs text-success-600 font-medium">
              <CheckCircle className="w-3.5 h-3.5" /> Public settings saved
            </span>
          )}
          <button
            type="button"
            disabled={!isAdmin || savingPublic}
            onClick={() => void savePublicSettings()}
            className="btn-primary disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {savingPublic ? 'Saving...' : 'Save Website Public Settings'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({ value, onChange, saved }: { value: OnOff; onChange: (v: OnOff) => void; saved: boolean }) {
  const isOn = value === 'on';
  return (
    <div className="flex items-center gap-3 shrink-0">
      {saved && (
        <span className="flex items-center gap-1 text-[11px] text-success-600 font-medium">
          <CheckCircle className="w-3 h-3" /> Saved
        </span>
      )}
      <span className={`text-xs font-medium ${isOn ? 'text-neutral-400' : 'text-neutral-700'}`}>Off</span>
      <button
        type="button"
        onClick={() => onChange(isOn ? 'off' : 'on')}
        className={`relative w-11 h-6 rounded-full transition-colors ${isOn ? 'bg-primary-600' : 'bg-neutral-300'}`}
        aria-pressed={isOn}
      >
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${isOn ? 'translate-x-5' : 'translate-x-0'}`} />
      </button>
      <span className={`text-xs font-medium ${isOn ? 'text-primary-700' : 'text-neutral-400'}`}>On</span>
    </div>
  );
}
