import { z } from 'zod';
import {
  DEEPGRAM_MODEL,
  DEEPGRAM_TOKEN_TTL_SECONDS,
  bearerToken,
  getUserIdFromJwt,
  type DeepgramLike,
  type UserClient,
} from '@stoodley/workers/lib';

export interface TokenDeps {
  userClientFor(jwt: string): UserClient;
  deepgram: DeepgramLike;
}

const bodySchema = z.object({ material_id: z.string().uuid() });
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Hard cap on one live recording (also returned to the client as max_session_seconds). */
export const MAX_LIVE_SESSION_SECONDS = 4 * 3600;
/** Slack on top of the remaining lecture seconds before we stop minting tokens for a material. */
const SESSION_MARGIN_SECONDS = 300;

/**
 * public.reserve_live_token (supabase/migrations/20261202000200): counts mints per material and per learner.
 * Not in the generated Database type yet, hence the narrow cast.
 */
type ReserveRpc = (fn: 'reserve_live_token', args: { p_material_id: string }) => PromiseLike<{ data: unknown; error: { message: string; hint?: string | null } | null }>;

function json(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
const fail = (status: number, error: string) => json(status, { error });

/**
 * Mint a short-lived Deepgram token for live lecture recording (docs/ai-pipeline.md 5.2).
 * Never returns or logs the Deepgram API key: only the granted short-lived token.
 */
export async function handleTokenRequest(request: Request, deps: TokenDeps): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } });
  }

  const jwt = bearerToken(request.headers.get('authorization'));
  if (!jwt) return fail(401, 'unauthorized');
  const db = deps.userClientFor(jwt);
  if (!(await getUserIdFromJwt(db, jwt))) return fail(401, 'unauthorized');

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'invalid_request');
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid_request');

  // RLS: only the signed-in learner's own materials are visible.
  const { data: material, error: materialError } = await db
    .from('materials')
    .select('id, kind, status, created_at')
    .eq('id', parsed.data.material_id)
    .maybeSingle();
  if (materialError) return fail(500, 'internal_error');
  if (!material) return fail(404, 'material_not_found');
  if (material.kind !== 'recording' || material.status !== 'uploading') return fail(409, 'not_recording');
  if (Date.now() - new Date(material.created_at).getTime() >= MAX_AGE_MS) return fail(409, 'expired');

  const { data: usage, error: usageError } = await db.rpc('get_usage');
  if (usageError) return fail(500, 'internal_error');
  const metric = (usage as { metrics?: { lecture_seconds?: { used?: number; limit?: number | null } } } | null)?.metrics?.lecture_seconds;
  const used = metric?.used ?? 0;
  const limit = metric?.limit ?? null;
  if (limit !== null && used >= limit) {
    return json(402, { error: 'quota_exceeded', metric: 'lecture_seconds', limit, used });
  }

  // A token only gates opening the WebSocket: bound how long (and how often) a material can keep streaming.
  const elapsedSeconds = (Date.now() - new Date(material.created_at).getTime()) / 1000;
  const remaining = limit === null ? null : limit - used;
  const sessionBudget = Math.min(MAX_LIVE_SESSION_SECONDS, remaining === null ? Infinity : remaining + SESSION_MARGIN_SECONDS);
  if (elapsedSeconds > sessionBudget) return fail(409, 'session_too_long');

  const reserve = await (db as unknown as { rpc: ReserveRpc }).rpc('reserve_live_token', { p_material_id: material.id });
  if (reserve.error) {
    const message = reserve.error.message;
    if (message.includes('too_many_tokens')) {
      return Response.json(
        { error: 'too_many_tokens', reason: reserve.error.hint ?? null },
        { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': reserve.error.hint === 'cooldown' ? '5' : '3600' } },
      );
    }
    if (message.includes('not_recording')) return fail(409, 'not_recording');
    if (message.includes('material_not_found')) return fail(404, 'material_not_found');
    return fail(500, 'internal_error');
  }
  const mints = (reserve.data as { mints?: number } | null)?.mints ?? null;
  // Log every mint (never the token) so materials that never finish their upload can be found.
  console.info('deepgram token minted', { material_id: material.id, mints, elapsed_seconds: Math.round(elapsedSeconds), used, limit });

  try {
    const grant = await deps.deepgram.auth.v1.tokens.grant({ ttl_seconds: DEEPGRAM_TOKEN_TTL_SECONDS });
    return json(200, {
      access_token: grant.access_token,
      expires_in: grant.expires_in,
      max_seconds: limit === null ? null : limit - used,
      max_session_seconds: MAX_LIVE_SESSION_SECONDS,
      model: DEEPGRAM_MODEL,
    });
  } catch (err) {
    console.error('deepgram token grant failed', err instanceof Error ? err.name : 'unknown');
    return fail(502, 'upstream_error');
  }
}
