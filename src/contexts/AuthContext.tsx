import { createContext, useContext, useEffect, useState } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase, getSessionWithRetry } from '../lib/supabase';
import type { UserProfile } from '../types';
import type { BlogPermissionKey, BlogPermissions } from '../types/blog';

export type UserRole = 'admin' | 'staff' | 'accountant' | 'user' | 'office_staff';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isAuthLoading: boolean;
  isAdmin: boolean;
  isAccountant: boolean;
  isStaff: boolean;
  isOfficeStaff: boolean;
  canAccessFinance: boolean;
  canAccessExpenses: boolean;
  canAccessInventory: boolean;
  canAccessSales: boolean;
  canAccessReports: boolean;
  canAccessB2B: boolean;
  canManageBlog: boolean;
  blogPermissions: BlogPermissions | null;
  canBlog: (perm: BlogPermissionKey, siteSlug?: string) => boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (username: string, password: string, role: UserRole, customEmail?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [blogPermissions, setBlogPermissions] = useState<BlogPermissions | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  const fetchProfile = async (userId: string) => {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    const resolvedProfile = data || null;
    setProfile(resolvedProfile);

    if (resolvedProfile && resolvedProfile.role !== 'admin') {
      const { data: permData } = await supabase
        .from('blog_permissions')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      setBlogPermissions((permData as BlogPermissions | null) || null);
    } else {
      setBlogPermissions(null);
    }

    return resolvedProfile;
  };

  useEffect(() => {
    let active = true;
    // Resolve both the persisted session and its profile before exposing the
    // application. A missing profile is a genuine unresolved/invalid-user
    // state, never an implicit staff role.
    const resolveAuthState = async (resolvedSession: Session | null) => {
      if (!active) return;
      setSession(resolvedSession);
      setUser(resolvedSession?.user ?? null);
      if (!resolvedSession?.user) {
        setProfile(null);
        setBlogPermissions(null);
        setIsAuthLoading(false);
        return;
      }
      try {
        await fetchProfile(resolvedSession.user.id);
      } catch {
        if (active) setProfile(null);
      } finally {
        if (active) setIsAuthLoading(false);
      }
    };

    getSessionWithRetry().then(resolveAuthState).catch(() => {
      if (active) setIsAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      console.log("Auth event:", event);
      void resolveAuthState(session);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  };

  const signUp = async (username: string, password: string, role: UserRole, customEmail?: string) => {
    const currentSession = await getSessionWithRetry();
    if (!currentSession?.access_token) return { error: 'Not authenticated. Please reload.' };

    const normalizedUsername = username.trim().toLowerCase();
    const email = (customEmail && customEmail.trim().toLowerCase()) || `${normalizedUsername}@prachifulagar.app`;

    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-create-user`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${currentSession.access_token}`,
        },
        body: JSON.stringify({ username: normalizedUsername, email, password, role }),
      }
    );
    const json = await res.json();
    if (!res.ok) return { error: json.error || 'Failed to create user.' };
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const role = profile?.role;
  const isAdmin = role === 'admin';
  const isAccountant = role === 'accountant';
  const isStaff = role === 'staff' || role === 'user';
  const isOfficeStaff = role === 'office_staff';

  const canBlog = (perm: BlogPermissionKey, siteSlug?: string): boolean => {
    if (isAdmin) return true;
    // Any non-admin role is eligible if an admin explicitly granted them a
    // permissions row — Blog access is never implied by the ERP role itself.
    if (!blogPermissions) return false;
    if (siteSlug && !blogPermissions.allowed_site_slugs.includes(siteSlug)) {
      return false;
    }
    const map: Record<BlogPermissionKey, boolean> = {
      view_dashboard: blogPermissions.can_view_dashboard,
      create_articles: blogPermissions.can_create_articles,
      edit_own_articles: blogPermissions.can_edit_own_articles,
      edit_all_articles: blogPermissions.can_edit_all_articles,
      publish_articles: blogPermissions.can_publish_articles,
      unpublish_articles: blogPermissions.can_unpublish_articles,
      delete_articles: blogPermissions.can_delete_articles,
      restore_revisions: blogPermissions.can_restore_revisions,
      manage_seo: blogPermissions.can_manage_seo,
      manage_site_settings: blogPermissions.can_manage_site_settings,
      manage_permissions: blogPermissions.can_manage_permissions,
    };
    return Boolean(map[perm]);
  };

  const canManageBlog =
    isAdmin ||
    canBlog('view_dashboard') ||
    canBlog('create_articles') ||
    canBlog('edit_own_articles') ||
    canBlog('edit_all_articles');

  return (
    <AuthContext.Provider value={{
      user, session, profile,
      isAuthLoading,
      isAdmin,
      isAccountant,
      isStaff,
      isOfficeStaff,
      canAccessFinance: isAdmin || isAccountant,
      canAccessExpenses: isAdmin || isAccountant || isStaff,
      canAccessInventory: isAdmin || isStaff || isAccountant,
      canAccessSales: isAdmin || isStaff || isAccountant,
      canAccessReports: isAdmin || isStaff || isAccountant,
      canAccessB2B: isAdmin || isStaff || isAccountant,
      canManageBlog,
      blogPermissions,
      canBlog,
      signIn, signUp, signOut,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
