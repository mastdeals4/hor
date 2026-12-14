import { createContext, useContext, useEffect, useState } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase, getSessionWithRetry } from '../lib/supabase';
import type { UserProfile } from '../types';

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
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (username: string, password: string, role: UserRole, customEmail?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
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
