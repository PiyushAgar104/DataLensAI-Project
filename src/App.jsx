import React, { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import Auth from './Auth.jsx';
import AppContent from './AppContent';
import BrandLogo from './components/BrandLogo';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return undefined;
    }

    let mounted = true;

    const getSession = async () => {
      const { data, error } = await supabase.auth.getSession();

      if (!mounted) return;

      if (error) {
        console.error('Session error:', error.message);
      }

      setSession(data?.session ?? null);
      setLoading(false);
    };

    getSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error('Logout error:', error.message);
    }
  };

  if (loading) {
    return (
      <div className="loading">
        <BrandLogo markSize={42} />
        <div className="loading-spinner" role="status" aria-label="Loading workspace" />
        <p>Preparing your workspace…</p>
      </div>
    );
  }

  if (!isSupabaseConfigured) {
    return (
      <main className="configuration-page">
        <BrandLogo markSize={42} />
        <div className="configuration-card">
          <h1>Connect your workspace</h1>
          <p>Authentication and account data are unavailable until Supabase is configured for this frontend.</p>
          <p className="configuration-code">Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in your local <code>.env</code>, then restart the Vite server.</p>
        </div>
      </main>
    );
  }

  if (!session) {
    return <Auth />;
  }

  return (
    <AppContent
      user={session.user}
      onLogout={handleLogout}
    />
  );
}
