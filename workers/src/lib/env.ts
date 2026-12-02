import { z } from 'zod';

/**
 * Server-only environment. Read lazily (never at import time) so the same modules load in the
 * Trigger.dev workers, the Next.js server (apps/web) and in tests without keys.
 *
 * Where each variable lives (see the root .env.example):
 *   workers/.env.local (dev) + Trigger.dev dashboard (deployed): every key below.
 *   apps/web/.env.local (server-only, never NEXT_PUBLIC_): SUPABASE_SECRET_KEY, ANTHROPIC_API_KEY,
 *     VOYAGE_API_KEY, DEEPGRAM_API_KEY, the STRIPE_* / REVENUECAT_* billing keys and APP_URL.
 *     SUPABASE_URL falls back to NEXT_PUBLIC_SUPABASE_URL, APP_URL to NEXT_PUBLIC_APP_URL.
 *   workers additionally: EXPO_ACCESS_TOKEN (optional) for push notifications.
 */
const voiceIdsSchema = z
  .string()
  .transform((raw, ctx) => {
    try {
      const parsed: unknown = JSON.parse(raw);
      const result = z.record(z.string().regex(/^[a-z0-9_]{1,32}$/), z.string().min(1)).safeParse(parsed);
      if (result.success) return result.data;
    } catch {
      // fall through
    }
    ctx.addIssue({ code: 'custom', message: 'must be JSON like {"sam":"<voice id>","jo":"<voice id>"}' });
    return z.NEVER;
  });

export const serverEnvSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SECRET_KEY: z.string().min(20),
  /** Publishable key; only the Next.js routes need it (to act as the signed-in learner). */
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  ANTHROPIC_API_KEY: z.string().min(10),
  VOYAGE_API_KEY: z.string().min(10),
  DEEPGRAM_API_KEY: z.string().min(10),
  ELEVENLABS_API_KEY: z.string().min(10),
  /** Maps the app's voice keys (profiles.podcast_host1_voice ...) to ElevenLabs voice ids. */
  ELEVENLABS_VOICE_IDS: voiceIdsSchema,

  // ---- Phase 3 (docs/product-logic.md). Billing keys are read only by apps/web/src/server/billing/**.
  /** Stripe secret key (sk_live_... / sk_test_... / rk_...). */
  STRIPE_SECRET_KEY: z.string().min(10),
  /** Signing secret of the Stripe webhook endpoint (whsec_...). */
  STRIPE_WEBHOOK_SECRET: z.string().min(10),
  /** Stripe Price ids for Pro (amounts live in Stripe, never in code). */
  STRIPE_PRICE_PRO_MONTHLY: z.string().min(3),
  STRIPE_PRICE_PRO_YEARLY: z.string().min(3),
  /** Free-trial length for first-time web subscribers; blank or 0 = no trial. */
  STRIPE_TRIAL_DAYS: z.coerce.number().int().min(0).max(30).optional(),
  /** The exact value RevenueCat sends in the Authorization header ("Bearer <this>"). */
  REVENUECAT_WEBHOOK_SECRET: z.string().min(16),
  /** Expo push "enhanced security" access token (optional: only needed when enabled in the Expo project). */
  EXPO_ACCESS_TOKEN: z.string().min(10).optional(),
  /** Public origin of the web app, for Stripe Checkout / Portal return URLs (falls back to NEXT_PUBLIC_APP_URL). */
  APP_URL: z.url(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type ServerEnvKey = keyof ServerEnv;

export class EnvError extends Error {
  constructor(readonly missing: string[]) {
    // Only names, never values.
    super(`Missing or invalid server env: ${missing.join(', ')}`);
    this.name = 'EnvError';
  }
}

type Source = Record<string, string | undefined>;

/** Fallbacks so apps/web can reuse its public vars for the non-secret values. */
const FALLBACKS: Partial<Record<ServerEnvKey, string>> = {
  SUPABASE_URL: 'NEXT_PUBLIC_SUPABASE_URL',
  SUPABASE_PUBLISHABLE_KEY: 'NEXT_PUBLIC_SUPABASE_KEY',
  APP_URL: 'NEXT_PUBLIC_APP_URL',
};

/**
 * Read and validate only the keys a code path needs.
 *   const { ANTHROPIC_API_KEY } = readEnv(['ANTHROPIC_API_KEY']);
 */
export function readEnv<K extends ServerEnvKey>(keys: readonly K[], source: Source = process.env): Pick<ServerEnv, K> {
  const out: Partial<ServerEnv> = {};
  const bad: string[] = [];
  for (const key of keys) {
    const fallback = FALLBACKS[key];
    const raw = nonEmpty(source[key]) ?? (fallback ? nonEmpty(source[fallback]) : undefined);
    const result = serverEnvSchema.shape[key].safeParse(raw);
    if (result.success) (out as Record<string, unknown>)[key] = result.data;
    else bad.push(key);
  }
  if (bad.length > 0) throw new EnvError(bad);
  return out as Pick<ServerEnv, K>;
}

function nonEmpty(value: string | undefined): string | undefined {
  return value && value.trim() !== '' ? value.trim() : undefined;
}
