import { describe, expect, it } from 'vitest';
import type { StoodleyClient } from './client';
import { StoodleyError } from './errors';
import type { Entitlement } from './types';
import { getEntitlement, listBillingSubscriptions, openBillingPortal, startCheckout, summarizeSubscription } from './queries/billing';

const NOW = new Date('2027-01-10T00:00:00.000Z');
const iso = (days: number) => new Date(NOW.getTime() + days * 86400000).toISOString();

function entitlement(over: Partial<Entitlement> = {}): Entitlement {
  return {
    user_id: 'u1', plan: 'free', billing_period: null, store: null, product_id: null, status: 'active', current_period_end: null,
    will_renew: false, stripe_customer_id: null, stripe_subscription_id: null, updated_at: iso(0), is_trial: false, ...over,
  };
}

function fakeClient(opts: { token?: string | null; entitlement?: Entitlement | null; subs?: unknown[] } = {}): StoodleyClient {
  const token = opts.token === undefined ? 'access.token' : opts.token;
  const result = (data: unknown) => ({ data, error: null });
  const builder = (table: string) => {
    const b: Record<string, unknown> = {
      select: () => b,
      eq: () => b,
      order: () => b,
      maybeSingle: async () => result(table === 'entitlements' ? (opts.entitlement ?? null) : null),
      then: (resolve: (v: unknown) => unknown) => resolve(result(table === 'billing_subscriptions' ? (opts.subs ?? []) : [])),
    };
    return b;
  };
  return {
    auth: { getSession: async () => ({ data: { session: token ? { access_token: token, user: { id: 'u1' } } : null }, error: null }) },
    from: builder,
  } as unknown as StoodleyClient;
}

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const caught = async (p: Promise<unknown>): Promise<StoodleyError> => {
  try {
    await p;
  } catch (e) {
    return e as StoodleyError;
  }
  throw new Error('expected rejection');
};

describe('queries', () => {
  it('getEntitlement reads the own row; throws not_authenticated without a session, not_found without a row', async () => {
    const row = entitlement({ plan: 'pro' });
    expect(await getEntitlement(fakeClient({ entitlement: row }))).toEqual(row);
    expect((await caught(getEntitlement(fakeClient({ token: null })))).code).toBe('not_authenticated');
    expect((await caught(getEntitlement(fakeClient({ entitlement: null })))).code).toBe('not_found');
  });

  it('listBillingSubscriptions returns rows or an empty list', async () => {
    expect(await listBillingSubscriptions(fakeClient({ subs: [{ id: 's1' }] }))).toEqual([{ id: 's1' }]);
    expect(await listBillingSubscriptions(fakeClient())).toEqual([]);
  });
});

describe('startCheckout / openBillingPortal', () => {
  it('posts the period with the bearer token and returns the url', async () => {
    const f = fakeFetch(200, { url: 'https://checkout.test/x' });
    const res = await startCheckout(fakeClient(), { period: 'yearly' }, { baseUrl: 'https://app.test/', fetch: f.impl });
    expect(res).toEqual({ url: 'https://checkout.test/x' });
    expect(f.calls[0]?.url).toBe('https://app.test/api/billing/checkout');
    expect(f.calls[0]?.init.method).toBe('POST');
    expect((f.calls[0]?.init.headers as Record<string, string>).Authorization).toBe('Bearer access.token');
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({ period: 'yearly' });
  });

  it('same-origin base url', async () => {
    const f = fakeFetch(200, { url: 'https://portal.test/y' });
    await openBillingPortal(fakeClient(), { baseUrl: '', fetch: f.impl });
    expect(f.calls[0]?.url).toBe('/api/billing/portal');
  });

  it('validates the period before any request', async () => {
    const f = fakeFetch(200, { url: 'x' });
    const err = await caught(startCheckout(fakeClient(), { period: 'weekly' } as never, { baseUrl: '', fetch: f.impl }));
    expect(err.code).toBe('validation');
    expect(f.calls).toHaveLength(0);
  });

  it('not_authenticated without a session (no request made)', async () => {
    const f = fakeFetch(200, { url: 'x' });
    expect((await caught(openBillingPortal(fakeClient({ token: null }), { baseUrl: '', fetch: f.impl }))).code).toBe('not_authenticated');
    expect(f.calls).toHaveLength(0);
  });

  it.each([
    [401, { error: 'unauthorized' }, 'not_authenticated'],
    [400, { error: 'invalid_request' }, 'validation'],
    [409, { error: 'already_subscribed', store: 'app_store' }, 'already_subscribed'],
    [404, { error: 'no_billing_customer' }, 'no_billing_customer'],
    [503, { error: 'billing_unavailable' }, 'billing_unavailable'],
    [502, { error: 'checkout_failed' }, 'checkout_failed'],
    [500, 'oops not json', 'checkout_failed'],
  ])('HTTP %i -> %s', async (status, body, code) => {
    const f = fakeFetch(status, body);
    const err = await caught(startCheckout(fakeClient(), { period: 'monthly' }, { baseUrl: '', fetch: f.impl }));
    expect(err).toBeInstanceOf(StoodleyError);
    expect(err.code).toBe(code);
  });

  it('already_subscribed carries the store in details', async () => {
    const f = fakeFetch(409, { error: 'already_subscribed', store: 'play_store' });
    expect((await caught(startCheckout(fakeClient(), { period: 'monthly' }, { baseUrl: '', fetch: f.impl }))).details).toBe('play_store');
  });

  it('network failure and a 200 without url are checkout_failed', async () => {
    const boom = (async () => {
      throw new TypeError('network');
    }) as unknown as typeof fetch;
    expect((await caught(startCheckout(fakeClient(), { period: 'monthly' }, { baseUrl: '', fetch: boom }))).code).toBe('checkout_failed');
    const f = fakeFetch(200, {});
    expect((await caught(openBillingPortal(fakeClient(), { baseUrl: '', fetch: f.impl }))).code).toBe('checkout_failed');
  });
});

describe('summarizeSubscription', () => {
  it('free: never subscribed', () => {
    expect(summarizeSubscription(entitlement(), NOW)).toEqual({ isPro: false, isTrial: false, state: 'free', periodEnd: null, store: null });
  });

  it('renews', () => {
    const s = summarizeSubscription(entitlement({ plan: 'pro', store: 'stripe', current_period_end: iso(20), will_renew: true }), NOW);
    expect(s).toMatchObject({ isPro: true, state: 'renews', periodEnd: iso(20), store: 'stripe', isTrial: false });
  });

  it('trial', () => {
    expect(summarizeSubscription(entitlement({ plan: 'pro', store: 'app_store', current_period_end: iso(5), will_renew: true, is_trial: true }), NOW)).toMatchObject({ isPro: true, isTrial: true, state: 'renews' });
  });

  it('canceled keeps Pro until the end', () => {
    expect(summarizeSubscription(entitlement({ plan: 'pro', status: 'canceled', store: 'play_store', current_period_end: iso(9) }), NOW)).toMatchObject({ isPro: true, state: 'ends' });
  });

  it('non-renewing active (e.g. promotional) ends; open-ended promotional is still Pro', () => {
    expect(summarizeSubscription(entitlement({ plan: 'pro', store: 'promotional', current_period_end: iso(3) }), NOW)).toMatchObject({ isPro: true, state: 'ends' });
    expect(summarizeSubscription(entitlement({ plan: 'pro', store: 'promotional', current_period_end: null }), NOW)).toMatchObject({ isPro: true, state: 'ends', periodEnd: null });
  });

  it('grace period is Pro and asks to fix payment; billing_issue is not Pro but also asks', () => {
    expect(summarizeSubscription(entitlement({ plan: 'pro', status: 'grace_period', store: 'app_store', current_period_end: iso(2), will_renew: true }), NOW)).toMatchObject({ isPro: true, state: 'grace' });
    expect(summarizeSubscription(entitlement({ plan: 'free', status: 'billing_issue', store: 'app_store', current_period_end: iso(-1) }), NOW)).toMatchObject({ isPro: false, state: 'grace' });
  });

  it('a lapsed grace_period (Stripe still retrying) still asks to fix payment, not "expired"', () => {
    expect(summarizeSubscription(entitlement({ plan: 'pro', status: 'grace_period', store: 'stripe', current_period_end: iso(-1), will_renew: true }), NOW)).toMatchObject({ isPro: false, state: 'grace' });
  });

  it('expired by status or by passed period_end (no event needed)', () => {
    expect(summarizeSubscription(entitlement({ plan: 'free', status: 'expired', store: 'stripe', current_period_end: iso(-1) }), NOW)).toMatchObject({ isPro: false, state: 'expired' });
    expect(summarizeSubscription(entitlement({ plan: 'pro', store: 'stripe', current_period_end: iso(-1), will_renew: true }), NOW)).toMatchObject({ isPro: false, state: 'expired' });
  });
});
