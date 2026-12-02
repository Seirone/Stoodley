import { beforeEach, describe, expect, it } from 'vitest';
import { FakeDeepgram, FakeSupabase } from '@stoodley/workers/testing';
import { handleTokenRequest } from './token';

const MATERIAL = '11111111-1111-4111-8111-111111111111';
const JWT = 'good.jwt.token';

let db: FakeSupabase;
let dg: FakeDeepgram;

const call = (opts: { auth?: string | null; body?: unknown; method?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const auth = opts.auth === undefined ? `Bearer ${JWT}` : opts.auth;
  if (auth) headers.authorization = auth;
  return handleTokenRequest(
    new Request('http://localhost/api/deepgram/token', {
      method: opts.method ?? 'POST',
      headers,
      ...(opts.method === 'GET' ? {} : { body: typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body ?? { material_id: MATERIAL }) }),
    }),
    { userClientFor: () => db.asClient(), deepgram: dg.asClient() },
  );
};

const usage = (used: number, limit: number | null) => ({ metrics: { lecture_seconds: { used, limit, period: 'month' } } });

beforeEach(() => {
  db = new FakeSupabase();
  dg = new FakeDeepgram();
  db.tokens.set(JWT, { sub: 'user-1', role: 'authenticated' });
  db.seed('materials', { id: MATERIAL, user_id: 'user-1', kind: 'recording', status: 'uploading' });
  db.onRpc('get_usage', () => usage(100, 3600));
  db.onRpc('reserve_live_token', () => ({ mints: 1, max_mints: 10 }));
});

describe('handleTokenRequest', () => {
  it('rejects non-POST', async () => {
    expect((await call({ method: 'GET' })).status).toBe(405);
  });

  it('401 without a bearer token or with an invalid JWT', async () => {
    const missing = await call({ auth: null });
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({ error: 'unauthorized' });
    expect((await call({ auth: 'Bearer bad.jwt' })).status).toBe(401);
    expect(dg.grantCalls).toHaveLength(0);
  });

  it('400 on invalid bodies', async () => {
    for (const body of [{ material_id: 'nope' }, {}, '{not json']) {
      const res = await call({ body });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_request' });
    }
  });

  it('404 when the material is not visible', async () => {
    db.tables.materials = [];
    const res = await call();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'material_not_found' });
  });

  it('409 for the wrong kind or status', async () => {
    db.tables.materials![0]!.kind = 'audio';
    expect(await (await call()).json()).toEqual({ error: 'not_recording' });
    db.tables.materials![0]!.kind = 'recording';
    db.tables.materials![0]!.status = 'ready';
    const res = await call();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'not_recording' });
  });

  it('409 when older than 24 h', async () => {
    db.tables.materials![0]!.created_at = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
    const res = await call();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'expired' });
  });

  it('402 when lecture seconds are used up', async () => {
    db.onRpc('get_usage', () => usage(3600, 3600));
    const res = await call();
    expect(res.status).toBe(402);
    expect(await res.json()).toEqual({ error: 'quota_exceeded', metric: 'lecture_seconds', limit: 3600, used: 3600 });
    expect(dg.grantCalls).toHaveLength(0);
  });

  it('returns max_seconds null on an unlimited plan', async () => {
    db.onRpc('get_usage', () => usage(99999, null));
    const res = await call();
    expect(res.status).toBe(200);
    expect((await res.json()).max_seconds).toBeNull();
  });

  it('happy path: grants a 30 s token, no-store', async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ access_token: 'fake-deepgram-jwt', expires_in: 30, max_seconds: 3500, max_session_seconds: 4 * 3600, model: 'nova-3' });
    expect(dg.grantCalls).toEqual([{ ttl_seconds: 30 }]);
  });

  it('429 when the mint limit is reached, without calling Deepgram (F7)', async () => {
    db.onRpc('reserve_live_token', () => {
      throw { message: 'too_many_tokens', code: 'P0001', hint: 'material' };
    });
    const res = await call();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'too_many_tokens', reason: 'material' });
    expect(res.headers.get('retry-after')).toBe('3600');
    expect(dg.grantCalls).toHaveLength(0);
  });

  it('reserves a mint for the material before granting (F7)', async () => {
    const seen: unknown[] = [];
    db.onRpc('reserve_live_token', (args) => {
      seen.push(args);
      return { mints: 2, max_mints: 10 };
    });
    expect((await call()).status).toBe(200);
    expect(seen).toEqual([{ p_material_id: MATERIAL }]);
  });

  it('409 once the material has been recording longer than the remaining quota plus a margin (F7)', async () => {
    db.onRpc('get_usage', () => usage(3000, 3600)); // 600 s left, margin 300 s
    db.tables.materials![0]!.created_at = new Date(Date.now() - 1000 * 1000).toISOString();
    const res = await call();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'session_too_long' });
    expect(dg.grantCalls).toHaveLength(0);
  });

  it('409 after 4 hours even on an unlimited plan (F7)', async () => {
    db.onRpc('get_usage', () => usage(0, null));
    db.tables.materials![0]!.created_at = new Date(Date.now() - (4 * 3600 + 60) * 1000).toISOString();
    const res = await call();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'session_too_long' });
  });

  it('502 when Deepgram fails', async () => {
    const failing = { auth: { v1: { tokens: { grant: () => Promise.reject(new Error('dg down')) } } } };
    const res = await handleTokenRequest(
      new Request('http://localhost/api/deepgram/token', {
        method: 'POST',
        headers: { authorization: `Bearer ${JWT}` },
        body: JSON.stringify({ material_id: MATERIAL }),
      }),
      { userClientFor: () => db.asClient(), deepgram: failing as never },
    );
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'upstream_error' });
  });
});
