import type { Database } from '@stoodley/core';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_KEY;

/** False until the Supabase URL and publishable key are set in .env.local */
export const isSupabaseConfigured = Boolean(url && key);

/**
 * Browser Supabase client. The session lives in localStorage (supabase-js default), so all data reads happen in
 * client components after mount; API routes get the user from the `Authorization: Bearer <jwt>` header (see apiFetch).
 */
export const supabase = createClient<Database>(url || 'http://localhost:54321', key || 'not-configured', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Turns Supabase/Postgres errors into short messages for the UI. */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/Invalid login credentials/i.test(msg)) return 'Wrong email or password.';
  if (/Email not confirmed/i.test(msg)) return 'Please confirm your email first (check your inbox).';
  if (/User already registered/i.test(msg)) return 'An account with this email already exists. Try signing in.';
  if (/Password should be/i.test(msg)) return 'Password must be at least 6 characters.';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'You seem to be offline. Check your connection and try again.';
  return msg;
}
