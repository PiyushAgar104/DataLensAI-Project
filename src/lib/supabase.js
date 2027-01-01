import { createClient } from '@supabase/supabase-js';
import { getSupabaseConfiguration } from './supabaseConfig';

const configuration = getSupabaseConfiguration(import.meta.env);

export const supabaseConfiguration = configuration;
export const isSupabaseConfigured = configuration.isConfigured;
export const supabase = isSupabaseConfigured
  ? createClient(configuration.url, configuration.anonKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      persistSession: true,
    },
  })
  : null;