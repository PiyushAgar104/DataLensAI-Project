import React, { useEffect, useRef, useState } from 'react';
import {
  isSupabaseConfigured,
  supabase,
  supabaseConfiguration,
} from './lib/supabase';
import {
  getAuthCallbackState,
  getAuthenticationSurface,
  isValidRecoverySession,
} from './lib/authCallback';
import Auth from './Auth.jsx';
import AppContent from './AppContent';
import BrandLogo from './components/BrandLogo';
import PublicLandingPage from './sections/PublicLandingPage';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryLinkError, setRecoveryLinkError] = useState(null);
  const [authRequestedMode, setAuthRequestedMode] = useState(null);
  const recoveryAccepted = useRef(false);
  const [callbackState] = useState(() => getAuthCallbackState(window.location.href));
  const authSurface = getAuthenticationSurface(
    isSupabaseConfigured,
    Boolean(authRequestedMode),
    callbackState.recoveryRequested,
  );

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return undefined;
    }

    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (isValidRecoverySession(event, session)) {
        recoveryAccepted.current = true;
        setRecoveryMode(true);
        setRecoveryLinkError(null);
      }
      if (event === 'SIGNED_OUT') {
        recoveryAccepted.current = false;
        setRecoveryMode(false);
      }
      setSession(session);
      setLoading(false);
    });

    const getSession = async () => {
      const { data, error } = await supabase.auth.getSession();

      if (!mounted) return;

      if (error) {
        console.error('Session error:', error.message);
      }

      setSession(data?.session ?? null);
      if (callbackState.recoveryRequested && !recoveryAccepted.current) {
        setRecoveryLinkError(
          callbackState.recoveryError
            || 'This password reset link is invalid or expired. Request a new reset link.'
        );
      }
      setLoading(false);
    };

    getSession();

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

  const emailConfirmed = Boolean(
    session?.user?.email_confirmed_at || session?.user?.confirmed_at
  );
  const authMode = recoveryMode && session
    ? 'reset'
    : recoveryLinkError
      ? 'reset-error'
    : session && !emailConfirmed
      ? 'confirmation'
      : 'login';

  if (loading) {
    return (
      <div className="loading">
        <BrandLogo markSize={42} />
        <div className="loading-spinner" role="status" aria-label="Loading workspace" />
        <p>Preparing your workspace…</p>
      </div>
    );
  }

  if (!session && !recoveryMode && !recoveryLinkError) {
    if (authSurface === 'public') {
      return <PublicLandingPage onOpenAuth={setAuthRequestedMode} />;
    }
    if (authSurface === 'configuration') {
      return (
        <main className="configuration-page">
          <BrandLogo markSize={42} />
          <div className="configuration-card">
            <h1>Authentication is unavailable</h1>
            <p>
              {supabaseConfiguration.invalidUrl
                ? 'The public Supabase URL in this app build is invalid.'
                : `This app build is missing ${supabaseConfiguration.missingVariables.join(' and ')}.`}
            </p>
            <p className="configuration-code">
              Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>
              {' '}in the Vercel environment used to build this deployment, then redeploy.
              Password-reset links must return to this same app origin.
            </p>
            {!callbackState.recoveryRequested && (
              <button type="button" className="btn-primary" onClick={() => setAuthRequestedMode(null)}>
                Return to DataLensAI
              </button>
            )}
          </div>
        </main>
      );
    }
    return (
      <Auth
        key={`public-${authRequestedMode}`}
        initialMode={authRequestedMode || 'login'}
        onBackToLanding={() => setAuthRequestedMode(null)}
      />
    );
  }

  if (!session || recoveryMode || !emailConfirmed || recoveryLinkError) {
    return (
      <Auth
        key={authMode}
        initialMode={authMode}
        initialEmail={session?.user?.email || ''}
        onResetComplete={() => {
          setRecoveryMode(false);
          setRecoveryLinkError(null);
          recoveryAccepted.current = false;
          const url = new URL(window.location.href);
          url.searchParams.delete('auth');
          url.searchParams.delete('code');
          url.searchParams.delete('error');
          url.searchParams.delete('error_code');
          url.searchParams.delete('error_description');
          window.history.replaceState({}, document.title, `${url.pathname}${url.search}`);
        }}
        onSignOut={handleLogout}
        recoveryLinkError={recoveryLinkError}
        recoverySessionValid={Boolean(
          recoveryMode && isValidRecoverySession('PASSWORD_RECOVERY', session)
        )}
        verificationRequired={Boolean(session && !emailConfirmed)}
      />
    );
  }

  return (
    <AppContent
      user={session.user}
      onLogout={handleLogout}
    />
  );
}
