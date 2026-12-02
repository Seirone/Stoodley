import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EnvError } from '@stoodley/workers/lib';
import { handleCheckout, type CheckoutDeps } from './checkout';
import { handlePortal } from './portal';
import { withBillingDeps } from './deps';
import { BillingFake, FakeStripe, USER, stripeSub } from './test-helpers';

const JWT = 'good.jwt.token';
const NOW = new Date('2027-01-10T12:00:30.000Z');
const config = { priceMonthly: 'price_m', priceYearly: 'price_y', trialDays: 7, appUrl: 'https://app.stoodley.test' };

let fake: BillingFake;
let stripe: FakeStripe;
let usagePlan: 'free' | 'pro';

const deps = (over: Partial<CheckoutDeps> = {}): CheckoutDeps => ({
  userClientFor: () => fake.sb.asClient(),
  db: fake.db,
  stripe,
  config,
  now: () => NOW,
  ...over,
});

const post = (url: string, opts: { auth?: string | null; body?: unknown; method?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const auth = opts.auth === undefined ? `Bearer ${JWT}` : opts.auth;
  if (auth) headers.authorization = auth;
  return new Request(url, { method: opts.method ?? 'POST', headers, ...(opts.method === 'GET' ? {} : { body: typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body ?? { period: 'monthly' }) }) });
};
const checkout = (opts: Parameters<typeof post>[1] = {}, d = deps()) => handleCheckout(post('http://localhost/api/billing/checkout', opts), d);
const future = (days: number) => new Date(NOW.getTime() + days * 86400000).toISOString();

beforeEach(() => {
  fake = new BillingFake();
  stripe = new FakeStripe();
  usagePlan = 'free';
  fake.sb.tokens.set(JWT, { sub: USER, role: 'authenticated' });
  fake.sb.onRpc('get_usage', () => ({ plan: usagePlan }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('checkout', () => {
  it('rejects non-POST, missing and invalid auth, and bad bodies', async () => {
    expect((await checkout({ method: 'GET' })).status).toBe(405);
    const noAuth = await checkout({ auth: null });
    expect(noAuth.status).toBe(401);
    expect(await noAuth.json()).toEqual({ error: 'unauthorized' });
    expect((await checkout({ auth: 'Bearer bad.jwt' })).status).toBe(401);
    for (const body of [{ period: 'weekly' }, {}, '{nope']) {
      const res = await checkout({ body });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_request' });
    }
    expect(stripe.sessions).toHaveLength(0);
  });

  it('creates a customer, links it and returns the session url (no-store)', async () => {
    const res = await checkout();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ url: 'https://checkout.stripe.test/c/pay_1' });
    expect(stripe.customersCreated).toEqual([{ metadata: { supabase_user_id: USER }, idempotencyKey: `customer:${USER}` }]);
    expect(fake.links).toEqual([{ userId: USER, customerId: 'cus_new_1' }]);

    const { params, idempotencyKey } = stripe.sessions[0]!;
    expect(params).toMatchObject({
      mode: 'subscription',
      line_items: [{ price: 'price_m', quantity: 1 }],
      customer: 'cus_new_1',
      client_reference_id: USER,
      allow_promotion_codes: true,
      success_url: 'https://app.stoodley.test/settings/subscription?checkout=success',
      cancel_url: 'https://app.stoodley.test/settings/subscription?checkout=canceled',
      subscription_data: { metadata: { supabase_user_id: USER }, trial_period_days: 7 },
    });
    expect(idempotencyKey).toBe(`checkout:${USER}:monthly:${Math.floor(NOW.getTime() / 60000)}`);
  });

  it('yearly uses the yearly price', async () => {
    await checkout({ body: { period: 'yearly' } });
    expect(stripe.sessions[0]?.params.line_items).toEqual([{ price: 'price_y', quantity: 1 }]);
    expect(stripe.sessions[0]?.idempotencyKey).toContain(':yearly:');
  });

  it('reuses the existing customer and does not link again', async () => {
    fake.seedUser(USER, 'cus_existing');
    await checkout();
    expect(stripe.customersCreated).toHaveLength(0);
    expect(fake.links).toHaveLength(0);
    expect(stripe.sessions[0]?.params.customer).toBe('cus_existing');
  });

  it('409 when Stripe still has a live (even unpaid) subscription for the customer; finished ones do not block', async () => {
    fake.seedUser(USER, 'cus_existing');
    stripe.subs.set('sub_x', stripeSub({ id: 'sub_x', customer: 'cus_existing', status: 'unpaid' }));
    const res = await checkout();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'already_subscribed', store: 'stripe' });
    expect(stripe.sessions).toHaveLength(0);
    stripe.subs.set('sub_x', stripeSub({ id: 'sub_x', customer: 'cus_existing', status: 'canceled' }));
    expect((await checkout()).status).toBe(200);
    expect(stripe.sessions[0]?.params.expires_at).toBe(Math.floor(NOW.getTime() / 1000) + 31 * 60);
  });

  it('trial only when the learner has no billing_subscriptions row', async () => {
    fake.sb.seed('billing_subscriptions', { user_id: USER, provider: 'stripe', external_id: 'sub_old', store: 'stripe', status: 'expired', period_end: future(-30) });
    await checkout();
    expect(stripe.sessions[0]?.params.subscription_data).toEqual({ metadata: { supabase_user_id: USER } });
  });

  it('no trial when STRIPE_TRIAL_DAYS is 0 or unset', async () => {
    await checkout({}, deps({ config: { ...config, trialDays: 0 } }));
    await checkout({}, deps({ config: { ...config, trialDays: undefined } }));
    for (const s of stripe.sessions) expect(s.params.subscription_data).toEqual({ metadata: { supabase_user_id: USER } });
  });

  it.each(['app_store', 'play_store', 'stripe', 'promotional'])('409 already_subscribed when Pro from %s', async (store) => {
    fake.sb.seed('entitlements', { user_id: USER, plan: 'pro', status: 'active', store, current_period_end: store === 'promotional' ? null : future(10) });
    const res = await checkout();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'already_subscribed', store });
    expect(stripe.sessions).toHaveLength(0);
  });

  it('canceled Pro with time left is still Pro; an expired period is not', async () => {
    fake.sb.seed('entitlements', { user_id: USER, plan: 'pro', status: 'canceled', store: 'app_store', current_period_end: future(3) });
    expect((await checkout()).status).toBe(409);
    fake.sb.tables.entitlements = [];
    fake.sb.seed('entitlements', { user_id: USER, plan: 'pro', status: 'canceled', store: 'app_store', current_period_end: future(-3) });
    expect((await checkout()).status).toBe(200);
  });

  it('409 when get_usage says pro even without a matching entitlement row', async () => {
    usagePlan = 'pro';
    const res = await checkout();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('already_subscribed');
  });

  it('503 billing_unavailable when env is missing (EnvError)', async () => {
    const res = await checkout({}, deps({ userClientFor: () => { throw new EnvError(['SUPABASE_URL']); } }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'billing_unavailable' });
    const viaFactory = await withBillingDeps(() => { throw new EnvError(['STRIPE_SECRET_KEY']); }, async () => new Response('never'));
    expect(viaFactory.status).toBe(503);
  });

  it('502 checkout_failed when Stripe fails or returns no url', async () => {
    stripe.sessionUrl = null;
    const res = await checkout();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'checkout_failed' });
    stripe.checkout.sessions.create = async () => { throw new Error('stripe down'); };
    expect((await checkout()).status).toBe(502);
  });
});

describe('portal', () => {
  const portal = (opts: Parameters<typeof post>[1] = {}) =>
    handlePortal(post('http://localhost/api/billing/portal', { body: {}, ...opts }), { userClientFor: () => fake.sb.asClient(), stripe, config });

  it('401 / 405', async () => {
    expect((await portal({ auth: null })).status).toBe(401);
    expect((await portal({ auth: 'Bearer bad.jwt' })).status).toBe(401);
    expect((await portal({ method: 'GET' })).status).toBe(405);
  });

  it('404 no_billing_customer without a Stripe customer', async () => {
    fake.seedUser(USER);
    const res = await portal();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'no_billing_customer' });
    expect(stripe.portals).toHaveLength(0);
  });

  it('returns the portal url with the subscription page as return url', async () => {
    fake.seedUser(USER, 'cus_77');
    const res = await portal();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ url: 'https://billing.stripe.test/p/session_1' });
    expect(stripe.portals).toEqual([{ customer: 'cus_77', return_url: 'https://app.stoodley.test/settings/subscription' }]);
  });

  it('503 when env is missing', async () => {
    const res = await handlePortal(post('http://localhost/api/billing/portal'), { userClientFor: () => { throw new EnvError(['SUPABASE_URL']); }, stripe, config });
    expect(res.status).toBe(503);
  });
});
