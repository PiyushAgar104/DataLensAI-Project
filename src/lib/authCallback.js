export function getAuthCallbackState(href) {
  const url = new URL(href, 'http://localhost');
  const params = new URLSearchParams(url.search);
  const hashParams = new URLSearchParams(url.hash.slice(1));

  for (const [key, value] of hashParams.entries()) {
    if (!params.has(key)) params.set(key, value);
  }

  const type = params.get('type');
  const errorCode = params.get('error_code') || params.get('error') || '';
  const errorDescription = params.get('error_description') || '';
  const recoveryRequested = params.get('auth') === 'recovery'
    || type === 'recovery'
    || errorCode.startsWith('otp_');

  return {
    recoveryRequested,
    recoveryError: recoveryRequested && (errorCode || errorDescription)
      ? 'This password reset link is invalid or expired. Request a new reset link.'
      : null,
  };
}

export function isValidRecoverySession(event, session, now = Date.now()) {
  return event === 'PASSWORD_RECOVERY'
    && hasValidSupabaseSession(session, now);
}

export function hasValidSupabaseSession(session, now = Date.now()) {
  if (!session?.access_token || !session?.user?.id) return false;
  if (Number.isFinite(session.expires_at)) {
    return session.expires_at * 1000 > now;
  }
  return true;
}

export function getAuthRedirectUrl(currentUrl, recovery = false) {
  const redirectUrl = new URL('/', currentUrl);
  if (recovery) redirectUrl.searchParams.set('auth', 'recovery');
  return redirectUrl.toString();
}

export function getAuthenticationSurface(isConfigured, authRequested, recoveryRequested) {
  if (!authRequested && !recoveryRequested) return 'public';
  return isConfigured ? 'auth' : 'configuration';
}
