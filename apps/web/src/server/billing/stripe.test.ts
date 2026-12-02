import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleStripeWebhook } from './stripe-webhook';
import { mapStripeSubscription } from './stripe-map';
import { BillingFake, FakeStripe, OTHER_USER, USER, WEBHOOK_SECRET, signedStripeRequest, stripeEvent, stripeSub } from './test-helpers';

let fake: BillingFake;
let stripe: FakeStripe;
const NOW = new Date('2027-01-10T12:00:00.000Z');
const nowSec = Math.floor(NOW.getTime() / 1000);

const send = (event: Record<string, unknown>, req?: Request) =>
  handleStripeWebhook(req ?? signedStripeRequest(event), { stripe, db: fake.db, webhookSecret: WEBHOOK_SECRET, now: () => NOW });

beforeEach(() => {
  fake = new BillingFake();
  fake.seedUser(USER, 'cus_1');
  stripe = new FakeStripe();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('signature', () => {
  it('400 without a signature header, with a bad signature, and for a tampered body', async () => {
    const event = stripeEvent('evt_1', 'invoice.paid', {});
    const unsigned = new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(event) });
    expect((await send(event, unsigned)).status).toBe(400);
    expect((await send(event, signedStripeRequest(event, { secret: 'whsec_other_secret_value' }))).status).toBe(400);
    expect((await send(event, signedStripeRequest(event, { body: JSON.stringify({ ...event, id: 'evt_x' }) + ' ' }))).status).toBe(200); // re-signed body is valid
    const tampered = signedStripeRequest(event);
    const bad = new Request(tampered.url, { method: 'POST', headers: tampered.headers, body: JSON.stringify({ ...event, id: 'evt_tampered' }) });
    expect((await send(event, bad)).status).toBe(400);
    expect(fake.event('stripe', 'evt_tampered')).toBeUndefined();
  });

  it('405 for GET', async () => {
    const res = await handleStripeWebhook(new Request('http://localhost/x'), { stripe, db: fake.db, webhookSecret: WEBHOOK_SECRET });
    expect(res.status).toBe(405);
  });
});

describe('events', () => {
  it('customer.subscription.updated re-fetches and upserts the snapshot; duplicate delivery is a no-op', async () => {
    stripe.subs.set('sub_1', stripeSub({ periodEnd: nowSec + 100_000 }));
    const event = stripeEvent('evt_a', 'customer.subscription.updated', { id: 'sub_1', status: 'canceled' /* stale payload: ignored */ });
    const res = await send(event);
    expect(res.status).toBe(200);
    expect(stripe.retrieved).toEqual(['sub_1']);
    expect(fake.upserts).toHaveLength(1);
    expect(fake.upserts[0]).toMatchObject({ userId: USER, snapshot: { provider: 'stripe', external_id: 'sub_1', status: 'active', store: 'stripe', event_at: NOW.toISOString() } });
    expect(fake.event('stripe', 'evt_a')).toMatchObject({ processed: true, error: null });

    const dup = await send(event);
    expect(dup.status).toBe(200);
    expect(await dup.json()).toMatchObject({ duplicate: true });
    expect(fake.upserts).toHaveLength(1);
    expect(stripe.retrieved).toHaveLength(1);
  });

  it('checkout.session.completed links the customer to client_reference_id and syncs the subscription', async () => {
    fake.seedUser(OTHER_USER);
    stripe.subs.set('sub_9', stripeSub({ id: 'sub_9', customer: 'cus_new', metadata: {}, status: 'trialing' }));
    const res = await send(stripeEvent('evt_c', 'checkout.session.completed', { id: 'cs_1', subscription: 'sub_9', customer: 'cus_new', client_reference_id: OTHER_USER }));
    expect(res.status).toBe(200);
    expect(fake.links).toEqual([{ userId: OTHER_USER, customerId: 'cus_new' }]);
    expect(fake.upserts[0]).toMatchObject({ userId: OTHER_USER, snapshot: { external_id: 'sub_9', is_trial: true, status: 'active' } });
  });

  it('checkout.session.completed cancels any other live subscription of the customer (no double billing)', async () => {
    stripe.subs.set('sub_old', stripeSub({ id: 'sub_old', customer: 'cus_1', status: 'active' }));
    stripe.subs.set('sub_gone', stripeSub({ id: 'sub_gone', customer: 'cus_1', status: 'canceled' }));
    stripe.subs.set('sub_new', stripeSub({ id: 'sub_new', customer: 'cus_1', status: 'trialing' }));
    const res = await send(stripeEvent('evt_dbl', 'checkout.session.completed', { id: 'cs_2', subscription: 'sub_new', customer: 'cus_1', client_reference_id: USER }));
    expect(res.status).toBe(200);
    expect(stripe.cancelled).toEqual(['sub_old']);
  });

  it('checkout.session.completed without a subscription (payment mode) is recorded only', async () => {
    const res = await send(stripeEvent('evt_p', 'checkout.session.completed', { id: 'cs_2', subscription: null, customer: 'cus_1' }));
    expect(res.status).toBe(200);
    expect(fake.upserts).toHaveLength(0);
    expect(fake.event('stripe', 'evt_p')?.processed).toBe(true);
  });

  it('checkout.session.completed with a customer already linked elsewhere is acknowledged with an error', async () => {
    fake.seedUser(OTHER_USER);
    const res = await send(stripeEvent('evt_ci', 'checkout.session.completed', { subscription: 'sub_1', customer: 'cus_1', client_reference_id: OTHER_USER }));
    expect(res.status).toBe(200);
    expect(fake.event('stripe', 'evt_ci')).toMatchObject({ processed: true, error: 'customer_in_use' });
    expect(fake.upserts).toHaveLength(0);
  });

  it.each([
    ['invoice.paid', 'invoice.paid'],
    ['invoice.payment_failed', 'invoice.payment_failed'],
  ])('%s uses invoice.parent.subscription_details.subscription', async (_name, type) => {
    stripe.subs.set('sub_inv', stripeSub({ id: 'sub_inv', status: 'past_due' }));
    const res = await send(stripeEvent(`evt_${type}`, type, { id: 'in_1', parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_inv' } } }));
    expect(res.status).toBe(200);
    expect(stripe.retrieved).toEqual(['sub_inv']);
    expect(fake.upserts[0]?.snapshot).toMatchObject({ external_id: 'sub_inv', status: 'grace_period' });
  });

  it('an invoice without a subscription (one-off) syncs nothing; unrelated events are acknowledged', async () => {
    expect((await send(stripeEvent('evt_i0', 'invoice.paid', { id: 'in_2', parent: null }))).status).toBe(200);
    expect((await send(stripeEvent('evt_x', 'customer.created', { id: 'cus_z' }))).status).toBe(200);
    expect(stripe.retrieved).toHaveLength(0);
    expect(fake.upserts).toHaveLength(0);
    expect(fake.event('stripe', 'evt_x')?.processed).toBe(true);
  });

  it('unknown customer: finished with error unknown_customer and 200', async () => {
    stripe.subs.set('sub_u', stripeSub({ id: 'sub_u', customer: 'cus_stranger', metadata: {} }));
    const res = await send(stripeEvent('evt_u', 'customer.subscription.created', { id: 'sub_u' }));
    expect(res.status).toBe(200);
    expect(fake.event('stripe', 'evt_u')).toMatchObject({ processed: true, error: 'unknown_customer' });
    expect(fake.upserts).toHaveLength(0);
  });

  it('metadata user that does not exist: unknown_user, 200', async () => {
    stripe.subs.set('sub_g', stripeSub({ id: 'sub_g', metadata: { supabase_user_id: '33333333-3333-4333-8333-333333333333' } }));
    const res = await send(stripeEvent('evt_g', 'customer.subscription.updated', { id: 'sub_g' }));
    expect(res.status).toBe(200);
    expect(fake.event('stripe', 'evt_g')?.error).toBe('unknown_user');
  });

  it('a subscription Stripe no longer knows is acknowledged', async () => {
    const res = await send(stripeEvent('evt_m', 'customer.subscription.deleted', { id: 'sub_gone' }));
    expect(res.status).toBe(200);
    expect(fake.event('stripe', 'evt_m')?.error).toBe('subscription_not_found');
  });

  it('unexpected error: finish(final=false) + 500, and the retry is processed', async () => {
    stripe.subs.set('sub_1', stripeSub());
    fake.failNextUpsert = true;
    const event = stripeEvent('evt_r', 'customer.subscription.updated', { id: 'sub_1' });
    const res = await send(event);
    expect(res.status).toBe(500);
    expect(fake.event('stripe', 'evt_r')).toMatchObject({ processed: false, attempts: 1 });
    expect(fake.event('stripe', 'evt_r')?.error).toContain('Error');

    const retry = await send(event);
    expect(retry.status).toBe(200);
    expect(fake.event('stripe', 'evt_r')).toMatchObject({ processed: true, attempts: 2, error: null });
    expect(fake.upserts).toHaveLength(1);
  });
});

describe('refunds and disputes', () => {
  beforeEach(() => {
    fake.sb.seed('billing_subscriptions', {
      user_id: USER, provider: 'stripe', external_id: 'sub_1', store: 'stripe', product_id: 'price_pro_m', billing_period: 'monthly',
      status: 'active', period_end: new Date(NOW.getTime() + 5 * 86400000).toISOString(), environment: 'production', last_event_at: '2027-01-01T00:00:00.000Z',
    });
    fake.sb.seed('billing_subscriptions', {
      user_id: USER, provider: 'stripe', external_id: 'sub_old', store: 'stripe', status: 'expired',
      period_end: new Date(NOW.getTime() - 86400000).toISOString(), environment: 'production', last_event_at: '2026-01-01T00:00:00.000Z',
    });
    stripe.subs.set('sub_1', stripeSub());
  });

  it('full refund cancels the effective Stripe subscription and marks it expired', async () => {
    const res = await send(stripeEvent('evt_f', 'charge.refunded', { id: 'ch_1', amount: 900, amount_refunded: 900, customer: 'cus_1' }));
    expect(res.status).toBe(200);
    expect(stripe.cancelled).toEqual(['sub_1']);
    expect(fake.upserts).toHaveLength(1);
    expect(fake.upserts[0]).toMatchObject({ userId: USER, snapshot: { external_id: 'sub_1', status: 'expired', will_renew: false, period_end: NOW.toISOString(), billing_period: 'monthly' } });
  });

  it('partial refund changes nothing', async () => {
    const res = await send(stripeEvent('evt_pr', 'charge.refunded', { id: 'ch_1', amount: 900, amount_refunded: 300, customer: 'cus_1' }));
    expect(res.status).toBe(200);
    expect(stripe.cancelled).toHaveLength(0);
    expect(fake.upserts).toHaveLength(0);
  });

  it('dispute resolves the customer through the charge', async () => {
    stripe.charges_.set('ch_d', { customer: 'cus_1' });
    const res = await send(stripeEvent('evt_d', 'charge.dispute.created', { id: 'dp_1', charge: 'ch_d' }));
    expect(res.status).toBe(200);
    expect(stripe.cancelled).toEqual(['sub_1']);
    expect(fake.upserts[0]?.snapshot.status).toBe('expired');
  });

  it('refund for an unknown customer: acknowledged with unknown_customer', async () => {
    const res = await send(stripeEvent('evt_fu', 'charge.refunded', { id: 'ch_2', amount: 100, amount_refunded: 100, customer: 'cus_nobody' }));
    expect(res.status).toBe(200);
    expect(fake.event('stripe', 'evt_fu')?.error).toBe('unknown_customer');
    expect(stripe.cancelled).toHaveLength(0);
  });

  it('a subscription already gone at Stripe is still expired locally', async () => {
    stripe.subs.delete('sub_1');
    const res = await send(stripeEvent('evt_g2', 'charge.refunded', { id: 'ch_3', amount: 100, amount_refunded: 100, customer: 'cus_1' }));
    expect(res.status).toBe(200);
    expect(fake.upserts[0]?.snapshot.status).toBe('expired');
  });
});

describe('mapStripeSubscription', () => {
  const at = (s: number) => new Date(s * 1000).toISOString();

  it('trialing -> active, trial, item period end', () => {
    const snap = mapStripeSubscription(stripeSub({ status: 'trialing', periodEnd: nowSec + 5 * 86400 }), NOW);
    expect(snap).toMatchObject({ status: 'active', is_trial: true, will_renew: true, period_end: at(nowSec + 5 * 86400), billing_period: 'monthly', product_id: 'price_pro_m' });
  });

  it('active -> active, not trial; yearly interval', () => {
    const snap = mapStripeSubscription(stripeSub({ interval: 'year', periodEnd: nowSec + 100 }), NOW);
    expect(snap).toMatchObject({ status: 'active', is_trial: false, will_renew: true, billing_period: 'yearly', environment: 'production', provider: 'stripe', store: 'stripe' });
  });

  it('active with cancel_at_period_end or cancel_at -> canceled, will_renew false', () => {
    expect(mapStripeSubscription(stripeSub({ cancel_at_period_end: true }), NOW)).toMatchObject({ status: 'canceled', will_renew: false });
    expect(mapStripeSubscription(stripeSub({ cancel_at: nowSec + 1000 }), NOW)).toMatchObject({ status: 'canceled', will_renew: false });
  });

  it('past_due -> grace_period capped at 7 days after the period started', () => {
    const start = nowSec - 2 * 86400;
    const long = mapStripeSubscription(stripeSub({ status: 'past_due', periodStart: start, periodEnd: start + 30 * 86400 }), NOW);
    expect(long).toMatchObject({ status: 'grace_period', period_end: at(start + 7 * 86400), will_renew: true, is_trial: false });
    const short = mapStripeSubscription(stripeSub({ status: 'past_due', periodStart: start, periodEnd: start + 3 * 86400 }), NOW);
    expect(short.period_end).toBe(at(start + 3 * 86400));
  });

  it.each(['unpaid', 'incomplete'])('%s -> billing_issue with the item period end', (status) => {
    const snap = mapStripeSubscription(stripeSub({ status, periodEnd: nowSec + 77 }), NOW);
    expect(snap).toMatchObject({ status: 'billing_issue', period_end: at(nowSec + 77), will_renew: false });
  });

  it.each(['canceled', 'incomplete_expired', 'paused'])('%s -> expired at ended_at or now', (status) => {
    expect(mapStripeSubscription(stripeSub({ status, ended_at: nowSec - 500 }), NOW)).toMatchObject({ status: 'expired', period_end: at(nowSec - 500), will_renew: false });
    expect(mapStripeSubscription(stripeSub({ status }), NOW).period_end).toBe(NOW.toISOString());
  });

  it('test mode is sandbox', () => {
    expect(mapStripeSubscription(stripeSub({ livemode: false }), NOW).environment).toBe('sandbox');
  });
});
