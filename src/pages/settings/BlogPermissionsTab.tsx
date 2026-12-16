import { useEffect, useState } from 'react';
import { ShieldCheck, Globe, Save, AlertCircle, CheckCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import type { UserProfile } from '../../types';
import type { BlogPermissions, ContentSite } from '../../types/blog';

const PERM_LABELS: {
  key: keyof Omit<BlogPermissions, 'user_id' | 'allowed_site_slugs' | 'updated_at'>;
  label: string;
}[] = [
  { key: 'can_view_dashboard', label: 'View Blog Dashboard' },
  { key: 'can_create_articles', label: 'Create Articles' },
  { key: 'can_edit_own_articles', label: 'Edit Own Articles' },
  { key: 'can_edit_all_articles', label: 'Edit All Articles' },
  { key: 'can_publish_articles', label: 'Publish Articles' },
  { key: 'can_unpublish_articles', label: 'Unpublish Articles' },
  { key: 'can_delete_articles', label: 'Delete Articles' },
  { key: 'can_restore_revisions', label: 'Restore Revisions' },
  { key: 'can_manage_seo', label: 'Manage SEO Settings' },
  { key: 'can_manage_site_settings', label: 'Manage Site Settings' },
  { key: 'can_manage_permissions', label: 'Manage Blog Permissions' },
];

const emptyPermissions = (userId: string): BlogPermissions => ({
  user_id: userId,
  can_view_dashboard: false,
  can_create_articles: false,
  can_edit_own_articles: false,
  can_edit_all_articles: false,
  can_publish_articles: false,
  can_unpublish_articles: false,
  can_delete_articles: false,
  can_restore_revisions: false,
  can_manage_seo: false,
  can_manage_site_settings: false,
  can_manage_permissions: false,
  allowed_site_slugs: [],
});

export default function BlogPermissionsTab() {
  const { user, canBlog } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [sites, setSites] = useState<ContentSite[]>([]);
  const [permsByUser, setPermsByUser] = useState<Record<string, BlogPermissions>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [savedUserId, setSavedUserId] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [usersRes, sitesRes, permsRes] = await Promise.all([
          supabase.from('user_profiles').select('*').order('created_at'),
          supabase.from('content_sites').select('*').order('name'),
          supabase.from('blog_permissions').select('*'),
        ]);

        if (usersRes.error) throw usersRes.error;
        if (sitesRes.error) throw sitesRes.error;
        if (permsRes.error) throw permsRes.error;

        setUsers((usersRes.data || []) as UserProfile[]);
        setSites((sitesRes.data || []) as ContentSite[]);

        const map: Record<string, BlogPermissions> = {};
        ((permsRes.data || []) as BlogPermissions[]).forEach((p) => {
          map[p.user_id] = p;
        });
        setPermsByUser(map);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load blog permissions (ensure Blog CMS migration is applied).'
        );
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  if (!canBlog('manage_permissions')) {
    return (
      <div className="p-6 max-w-3xl">
        <div className="card text-xs text-neutral-500">
          You do not have permission to manage Blog permissions.
        </div>
      </div>
    );
  }

  const getUserPerms = (userId: string): BlogPermissions =>
    permsByUser[userId] || emptyPermissions(userId);

  const toggleFlag = (
    userId: string,
    key: keyof Omit<BlogPermissions, 'user_id' | 'allowed_site_slugs' | 'updated_at'>
  ) => {
    setPermsByUser((prev) => {
      const current = prev[userId] || emptyPermissions(userId);
      return {
        ...prev,
        [userId]: { ...current, [key]: !current[key] },
      };
    });
  };

  const toggleSite = (userId: string, siteSlug: string) => {
    setPermsByUser((prev) => {
      const current = prev[userId] || emptyPermissions(userId);
      const exists = current.allowed_site_slugs.includes(siteSlug);
      const nextSlugs = exists
        ? current.allowed_site_slugs.filter((s) => s !== siteSlug)
        : [...current.allowed_site_slugs, siteSlug];
      return {
        ...prev,
        [userId]: { ...current, allowed_site_slugs: nextSlugs },
      };
    });
  };

  const saveUserPerms = async (userId: string) => {
    setSavingUserId(userId);
    try {
      const p = getUserPerms(userId);
      const { error: upsertErr } = await supabase.from('blog_permissions').upsert(
        {
          ...p,
          user_id: userId,
          updated_by: user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (upsertErr) throw upsertErr;
      setSavedUserId(userId);
      toast.success('Blog permissions saved');
      setTimeout(() => setSavedUserId((s) => (s === userId ? null : s)), 2000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save permissions');
    } finally {
      setSavingUserId(null);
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
      <div className="card bg-primary-50/40 border-primary-100 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-primary-700 shrink-0 mt-0.5" />
        <div className="text-xs text-neutral-700 space-y-0.5">
          <p className="font-semibold text-neutral-900">
            Granular Blog &amp; Website Access Control
          </p>
          <p className="text-neutral-600">
            Administrators always retain full Blog access. No user receives Blog access by
            default. Any non-admin user explicitly granted permissions and website access below
            can use the Blog CMS; access is controlled per person, not by ERP role.
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 bg-error-50 border border-error-200 text-error-700 text-xs rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-3">
        {users.map((u) => {
          const isAdminUser = u.role === 'admin';
          const isEligible = !isAdminUser;
          const p = getUserPerms(u.id);

          return (
            <div key={u.id} className="card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-neutral-900">
                      {u.display_name || u.username || u.email}
                    </span>
                    <span className="badge bg-neutral-100 text-neutral-700">
                      {u.role}
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-400">{u.email}</p>
                </div>

                {isAdminUser ? (
                  <span className="text-xs font-medium text-success-700 bg-success-50 px-2.5 py-1 rounded-lg">
                    Full Admin Access (Always Enabled)
                  </span>
                ) : !isEligible ? (
                  <span className="text-xs text-neutral-400">
                    Administrators manage Blog access for other admins in user management
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    {savedUserId === u.id && (
                      <span className="inline-flex items-center gap-1 text-xs text-success-600 font-medium">
                        <CheckCircle className="w-3.5 h-3.5" /> Saved
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={savingUserId === u.id}
                      onClick={() => void saveUserPerms(u.id)}
                      className="btn-primary disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingUserId === u.id ? 'Saving...' : 'Save Permissions'}
                    </button>
                  </div>
                )}
              </div>

              {isEligible && (
                <>
                  {/* Website Scope */}
                  <div className="pt-2 border-t border-neutral-100">
                    <p className="text-[11px] font-semibold text-neutral-600 mb-1.5 flex items-center gap-1">
                      <Globe className="w-3 h-3 text-primary-600" />
                      Authorized Websites
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {sites.map((s) => {
                        const checked = p.allowed_site_slugs.includes(s.slug);
                        return (
                          <label
                            key={s.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-primary-50 border-primary-300 text-primary-800 font-medium'
                                : 'bg-white border-neutral-200 text-neutral-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSite(u.id, s.slug)}
                              className="rounded text-primary-600 focus:ring-primary-500"
                            />
                            {s.name} ({s.domain})
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Granular Action Permissions */}
                  <div className="pt-2 border-t border-neutral-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {PERM_LABELS.map((item) => (
                      <label
                        key={item.key}
                        className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(p[item.key])}
                          onChange={() => toggleFlag(u.id, item.key)}
                          className="rounded text-primary-600 focus:ring-primary-500"
                        />
                        {item.label}
                      </label>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
