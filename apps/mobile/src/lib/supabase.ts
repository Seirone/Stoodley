import 'expo-sqlite/localStorage/install';

import type { Database } from '@stoodley/core';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

/** False until the Supabase URL and publishable key are set in .env.local */
export const isSupabaseConfigured = Boolean(url && key);

export const supabase = createClient<Database>(url || 'http://localhost:54321', key || 'not-configured', {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Only refresh the session while the app is in the foreground (native).
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Turns Supabase/Postgres errors into short messages for the UI. */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/Invalid login credentials/i.test(msg)) return 'Wrong email or password.';
  if (/Email not confirmed/i.test(msg)) return 'Please confirm your email first (check your inbox).';
  if (/User already registered/i.test(msg)) return 'An account with this email already exists. Try signing in.';
  if (/Password should be/i.test(msg)) return 'Password must be at least 6 characters.';
  return msg;
}
