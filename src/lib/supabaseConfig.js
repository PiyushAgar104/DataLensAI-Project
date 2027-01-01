export function getSupabaseConfiguration(environment = {}) {
  const url = typeof environment.VITE_SUPABASE_URL === 'string'
    ? environment.VITE_SUPABASE_URL.trim()
    : '';
  const anonKey = typeof environment.VITE_SUPABASE_ANON_KEY === 'string'
    ? environment.VITE_SUPABASE_ANON_KEY.trim()
    : '';

  let validUrl = false;
  if (url) {
    try {
      const parsed = new URL(url);
      validUrl = parsed.protocol === 'https:'
        || (parsed.protocol === 'http:'
          && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname));
    } catch {
      validUrl = false;
    }
  }

  const missingVariables = [];
  if (!url) missingVariables.push('VITE_SUPABASE_URL');
  if (!anonKey) missingVariables.push('VITE_SUPABASE_ANON_KEY');

  return {
    url,
    anonKey,
    isConfigured: validUrl && Boolean(anonKey),
    missingVariables,
    invalidUrl: Boolean(url) && !validUrl,
  };
}
