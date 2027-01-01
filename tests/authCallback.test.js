import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAuthCallbackState,
  getAuthRedirectUrl,
  hasValidSupabaseSession,
  isValidRecoverySession,
} from '../src/lib/authCallback.js';

test('marks a recovery callback query without treating it as authorization', () => {
  const callback = getAuthCallbackState(
    'https://app.example/?auth=recovery&code=temporary-code'
  );

  assert.equal(callback.recoveryRequested, true);
  assert.equal(callback.recoveryError, null);
});

test('recognizes Supabase recovery type in the URL fragment', () => {
  const callback = getAuthCallbackState(
    'https://app.example/#access_token=hidden&type=recovery'
  );

  assert.equal(callback.recoveryRequested, true);
  assert.equal(callback.recoveryError, null);
});

test('reports expired recovery links without exposing callback tokens', () => {
  const callback = getAuthCallbackState(
    'https://app.example/?error_code=otp_expired&error_description=Link+expired'
  );

  assert.equal(callback.recoveryRequested, true);
  assert.match(callback.recoveryError, /invalid or expired/);
  assert.equal(callback.recoveryError.includes('hidden'), false);
});

test('requires Supabase recovery event and a valid session before password reset', () => {
  const validSession = { access_token: 'token', user: { id: 'user-id' } };

  assert.equal(isValidRecoverySession('PASSWORD_RECOVERY', validSession), true);
  assert.equal(isValidRecoverySession('SIGNED_IN', validSession), false);
  assert.equal(isValidRecoverySession('PASSWORD_RECOVERY', null), false);
  assert.equal(isValidRecoverySession('PASSWORD_RECOVERY', { user: { id: 'user-id' } }), false);
});

test('rejects expired recovery sessions', () => {
  const session = {
    access_token: 'token',
    expires_at: 10,
    user: { id: 'user-id' },
  };

  assert.equal(hasValidSupabaseSession(session, 9_000), true);
  assert.equal(hasValidSupabaseSession(session, 10_000), false);
  assert.equal(isValidRecoverySession('PASSWORD_RECOVERY', session, 10_000), false);
});

test('builds recovery redirects on the current deployment origin', () => {
  assert.equal(
    getAuthRedirectUrl('https://data-lens-ai-project.vercel.app/login?from=home', true),
    'https://data-lens-ai-project.vercel.app/?auth=recovery',
  );
  assert.equal(
    getAuthRedirectUrl('http://localhost:5173/'),
    'http://localhost:5173/',
  );
});
