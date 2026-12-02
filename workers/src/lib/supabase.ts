import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@stoodley/core';
import { readEnv } from './env';

/** Service-role client typed with the shared schema. Bypasses RLS: always pass user_id explicitly. */
export type AdminClient = SupabaseClient<Database>;
/** Client acting as the signed-in learner (RLS applies). Used by the Next.js routes. */
export type UserClient = SupabaseClient<Database>;

const NO_SESSION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } as const;

/** Secret-key client for workers and server routes. Never ship this to a browser or the app bundle. */
export function createAdminClient(
  env: { SUPABASE_URL: string; SUPABASE_SECRET_KEY: string } = readEnv(['SUPABASE_URL', 'SUPABASE_SECRET_KEY']),
): AdminClient {
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: NO_SESSION });
}

/**
 * Client that forwards the learner's JWT (from `Authorization: Bearer <jwt>`), so RPCs see `auth.uid()`
 * and RLS applies. Validate the token first (see `getUserIdFromJwt`).
 */
export function createUserClient(
  accessToken: string,
  env: { SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string } = readEnv(['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY']),
): UserClient {
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: NO_SESSION,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/** Extract the bearer token from a request header value. Returns null when absent or malformed. */
export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+([A-Za-z0-9\-_.]+)$/.exec(header.trim());
  return match?.[1] ?? null;
}

/**
 * Verify a learner JWT with Supabase Auth and return the user id, or null when invalid/expired.
 * `getClaims` verifies asymmetric JWTs locally (JWKS) and falls back to the Auth server.
 */
export async function getUserIdFromJwt(client: UserClient | AdminClient, accessToken: string): Promise<string | null> {
  const { data, error } = await client.auth.getClaims(accessToken);
  if (error || !data?.claims?.sub) return null;
  if (data.claims.role !== 'authenticated') return null;
  return data.claims.sub;
}

/** Throw a readable error for a PostgREST result. Keeps call sites short: `must(await db.from(...))`. */
export function must<T>(result: { data: T; error: { message: string; code?: string } | null }, what = 'query'): NonNullable<T> {
  if (result.error) {
    const err = new Error(`${what} failed: ${result.error.message}`) as Error & { code?: string };
    err.code = result.error.code;
    throw err;
  }
  if (result.data === null || result.data === undefined) throw new Error(`${what} returned no data`);
  return result.data as NonNullable<T>;
}
