import assert from 'node:assert/strict';
import test from 'node:test';
import { getSupabaseConfiguration } from '../src/lib/supabaseConfig.js';
import { getAuthenticationSurface } from '../src/lib/authCallback.js';

test('missing Supabase variables disable auth without blocking public pages', () => {
  const configuration = getSupabaseConfiguration({});

  assert.equal(configuration.isConfigured, false);
  assert.deepEqual(configuration.missingVariables, [
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_ANON_KEY',
  ]);
  assert.equal(getAuthenticationSurface(false, false, false), 'public');
  assert.equal(getAuthenticationSurface(false, true, false), 'configuration');
});

test('valid public Supabase variables are trimmed and accepted', () => {
  const configuration = getSupabaseConfiguration({
    VITE_SUPABASE_URL: ' https://project.supabase.co ',
    VITE_SUPABASE_ANON_KEY: ' publishable-key ',
  });

  assert.equal(configuration.isConfigured, true);
  assert.equal(configuration.url, 'https://project.supabase.co');
  assert.equal(configuration.anonKey, 'publishable-key');
  assert.equal(getAuthenticationSurface(true, true, false), 'auth');
});

test('invalid Supabase URLs do not initialize the shared client', () => {
  const configuration = getSupabaseConfiguration({
    VITE_SUPABASE_URL: 'ftp://project.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'publishable-key',
  });

  assert.equal(configuration.isConfigured, false);
  assert.equal(configuration.invalidUrl, true);
});
