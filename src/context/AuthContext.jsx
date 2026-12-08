import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, supabaseConfigError } from '../services/supabase';

const AuthContext = createContext(null);

function mapSupabaseUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    full_name: user.user_metadata?.full_name || user.user_metadata?.name || user.email,
    auth_provider: user.app_metadata?.provider || 'email',
    email_verified: Boolean(user.email_confirmed_at),
    created_at: user.created_at || null,
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(supabaseConfigError);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return undefined;
    }

    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setConnectionError(error.message);
      setUser(mapSupabaseUser(data.session?.user));
      setLoading(false);
    }).catch((error) => {
      if (!active) return;
      setConnectionError(error.message);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(mapSupabaseUser(session?.user));
      setConnectionError('');
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    connectionError,
    configured: Boolean(supabase),
    async login(email, password) {
      if (!supabase) throw new Error(supabaseConfigError);
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      setUser(mapSupabaseUser(data.user));
      setConnectionError('');
    },
    async signup(name, email, password) {
      if (!supabase) throw new Error(supabaseConfigError);
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: name.trim() } },
      });
      if (error) throw error;
      setUser(mapSupabaseUser(data.session?.user));
      return { confirmationRequired: !data.session };
    },
    async resetPassword(email) {
      if (!supabase) throw new Error(supabaseConfigError);
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
    },
    async completePasswordReset(password) {
      if (!supabase) throw new Error(supabaseConfigError);
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
    },
    async logout() {
      if (!supabase) throw new Error(supabaseConfigError);
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setUser(null);
    },
  }), [connectionError, loading, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
