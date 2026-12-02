import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authorizationMatches, handleRevenueCatWebhook } from './revenuecat-webhook';
import { BillingFake, OTHER_USER, USER } from './test-helpers';

const SECRET = 'rc_webhook_secret_value_123';
const NOW = new Date('2027-01-10T12:00:00.000Z');
const nowMs = NOW.getTime();
const DAY = 86_400_000;

let fake: BillingFake;
let n = 0;

function event(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: `rc_evt_${++n}`,
    type: 'INITIAL_PURCHASE',
    app_user_id: USER,
    original_app_user_id: USER,
    aliases: [USER],
    product_id: 'stoodley_pro_monthly',
    entitlement_ids: ['pro'],
    store: 'APP_STORE',
    environment: 'PRODUCTION',
    period_type: 'NORMAL',
    event_timestamp_ms: nowMs,
    expiration_at_ms: nowMs + 30 * DAY,
    original_transaction_id: 'tx_100',
    ...over,
  };
}

const send = (ev: Record<string, unknown>, auth: string | null = `Bearer ${SECRET}`) =>
  handleRevenueCatWebhook(
    new Request('http://localhost/api/billing/revenuecat/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
      body: JSON.stringify({ api_version: '1.0', event: ev }),
    }),
    { db: fake.db, secret: SECRET, now: () => NOW },
  );

beforeEach(() => {
  fake = new BillingFake();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('authorization', () => {
  it('401 without, with a wrong, or with a differently sized secret; nothing is stored', async () => {
    for (const auth of [null, 'Bearer nope', `Bearer ${SECRET}x`, SECRET, `bearer ${SECRET}`]) {
      const res = await send(event(), auth);
      expect(res.status).toBe(401);
    }
    expect(fake.events.size).toBe(0);
  });

  it('constant-time compare accepts only the exact header', () => {
    expect(authorizationMatches(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(authorizationMatches(`Bearer ${SECRET.slice(0, -1)}X`, SECRET)).toBe(false);
    expect(authorizationMatches(null, SECRET)).toBe(false);
  });

  it('400 for a malformed body, 405 for GET', async () => {
    const bad = await handleRevenueCatWebhook(
      new Request('http://localhost/x', { method: 'POST', headers: { authorization: `Bearer ${SECRET}` }, body: '{"event":{}}' }),
      { db: fake.db, secret: SECRET },
    );
    expect(bad.status).toBe(400);
    expect((await handleRevenueCatWebhook(new Request('http://localhost/x'), { db: fake.db, secret: SECRET })).status).toBe(405);
  });
});

describe('event types', () => {
  const snapshotOf = (i = 0) => fake.upserts[i]?.snapshot;

  it.each(['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'SUBSCRIPTION_EXTENDED', 'REFUND_REVERSED'])('%s -> active until expiration, renews', async (type) => {
    const res = await send(event({ type }));
    expect(res.status).toBe(200);
    expect(fake.upserts[0]?.userId).toBe(USER);
    expect(snapshotOf()).toMatchObject({
      provider: 'revenuecat', external_id: 'tx_100', store: 'app_store', status: 'active', will_renew: true, is_trial: false,
      period_end: new Date(nowMs + 30 * DAY).toISOString(), billing_period: 'monthly', environment: 'production', event_at: NOW.toISOString(),
    });
  });

  it('TEMPORARY_ENTITLEMENT_GRANT -> active, will not renew', async () => {
    await send(event({ type: 'TEMPORARY_ENTITLEMENT_GRANT' }));
    expect(snapshotOf()).toMatchObject({ status: 'active', will_renew: false });
  });

  it('trial period type, sandbox, Play store, yearly base plan', async () => {
    await send(event({ period_type: 'TRIAL', environment: 'SANDBOX', store: 'PLAY_STORE', product_id: 'stoodley_pro:yearly' }));
    expect(snapshotOf()).toMatchObject({ is_trial: true, environment: 'sandbox', store: 'play_store', billing_period: 'yearly', product_id: 'stoodley_pro:yearly' });
  });

  it('MAC_APP_STORE and PROMOTIONAL map to app_store and promotional', async () => {
    await send(event({ store: 'MAC_APP_STORE' }));
    await send(event({ store: 'PROMOTIONAL', original_transaction_id: 'tx_promo' }));
    expect(fake.upserts.map((u) => u.snapshot.store)).toEqual(['app_store', 'promotional']);
  });

  it('external_id falls back to rc:<user>:<product>', async () => {
    await send(event({ original_transaction_id: undefined }));
    expect(snapshotOf()?.external_id).toBe(`rc:${USER}:stoodley_pro_monthly`);
  });

  it('CANCELLATION -> canceled, Pro until expiration', async () => {
    await send(event({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE' }));
    expect(snapshotOf()).toMatchObject({ status: 'canceled', will_renew: false, period_end: new Date(nowMs + 30 * DAY).toISOString() });
  });

  it('CANCELLATION by customer support (refund) -> expired now', async () => {
    await send(event({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', expiration_at_ms: nowMs - 1000 }));
    expect(snapshotOf()).toMatchObject({ status: 'expired', will_renew: false, period_end: new Date(nowMs - 1000).toISOString() });
    await send(event({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', expiration_at_ms: nowMs + 5 * DAY }));
    expect(snapshotOf(1)?.period_end).toBe(NOW.toISOString()); // never later than now
  });

  it('BILLING_ISSUE with store grace -> grace_period until grace end; without -> billing_issue', async () => {
    await send(event({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: nowMs + 3 * DAY, expiration_at_ms: nowMs - DAY }));
    expect(snapshotOf(0)).toMatchObject({ status: 'grace_period', period_end: new Date(nowMs + 3 * DAY).toISOString(), will_renew: true });
    await send(event({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: null, expiration_at_ms: nowMs - DAY }));
    expect(snapshotOf(1)).toMatchObject({ status: 'billing_issue', period_end: new Date(nowMs - DAY).toISOString() });
    await send(event({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: nowMs - 1, expiration_at_ms: nowMs - DAY }));
    expect(snapshotOf(2)?.status).toBe('billing_issue');
  });

  it('EXPIRATION -> expired', async () => {
    await send(event({ type: 'EXPIRATION', expiration_at_ms: nowMs - 5 }));
    expect(snapshotOf()).toMatchObject({ status: 'expired', will_renew: false, period_end: new Date(nowMs - 5).toISOString() });
  });

  it('SUBSCRIPTION_PAUSED keeps the stored status, ends auto-renew', async () => {
    fake.sb.seed('billing_subscriptions', { user_id: USER, provider: 'revenuecat', external_id: 'tx_100', store: 'app_store', status: 'grace_period', period_end: new Date(nowMs + DAY).toISOString() });
    await send(event({ type: 'SUBSCRIPTION_PAUSED' }));
    expect(snapshotOf()).toMatchObject({ status: 'grace_period', will_renew: false });
  });

  it('PRODUCT_CHANGE, TEST, NON_RENEWING_PURCHASE, INVOICE_ISSUANCE: recorded, no state change', async () => {
    for (const type of ['PRODUCT_CHANGE', 'TEST', 'NON_RENEWING_PURCHASE', 'INVOICE_ISSUANCE', 'SOMETHING_NEW']) {
      const ev = event({ type });
      expect((await send(ev)).status).toBe(200);
      expect(fake.event('revenuecat', String(ev.id))).toMatchObject({ processed: true, error: null, type });
    }
    expect(fake.upserts).toHaveLength(0);
  });

  it('events for other entitlements do not change state', async () => {
    await send(event({ entitlement_ids: ['other'] }));
    await send(event({ entitlement_ids: null }));
    expect(fake.upserts).toHaveLength(0);
  });

  it('TRANSFER moves subscriptions between existing users and ignores anonymous ids', async () => {
    fake.seedUser(OTHER_USER);
    const res = await send(event({ type: 'TRANSFER', entitlement_ids: null, app_user_id: undefined, transferred_from: [USER, '$RCAnonymousID:abc'], transferred_to: [OTHER_USER] }));
    expect(res.status).toBe(200);
    expect(fake.transfers).toEqual([{ provider: 'revenuecat', from: USER, to: OTHER_USER }]);
  });

  it('TRANSFER to an unknown user is acknowledged with unknown_user', async () => {
    const ev = event({ type: 'TRANSFER', entitlement_ids: null, transferred_from: [USER], transferred_to: ['$RCAnonymousID:zzz'] });
    expect((await send(ev)).status).toBe(200);
    expect(fake.transfers).toHaveLength(0);
    expect(fake.event('revenuecat', String(ev.id))?.error).toBe('unknown_user');
  });
});

describe('identity, stores, ordering, retries', () => {
  it('anonymous app user id: stored with unknown_user and acknowledged', async () => {
    const ev = event({ app_user_id: '$RCAnonymousID:abcdef', original_app_user_id: '$RCAnonymousID:abcdef', aliases: ['$RCAnonymousID:abcdef'] });
    const res = await send(ev);
    expect(res.status).toBe(200);
    expect(fake.upserts).toHaveLength(0);
    expect(fake.event('revenuecat', String(ev.id))).toMatchObject({ processed: true, error: 'unknown_user' });
  });

  it('resolves through original_app_user_id and aliases', async () => {
    await send(event({ app_user_id: '$RCAnonymousID:x', original_app_user_id: '$RCAnonymousID:x', aliases: ['$RCAnonymousID:x', USER] }));
    expect(fake.upserts[0]?.userId).toBe(USER);
    fake.seedUser(OTHER_USER);
    await send(event({ app_user_id: 'not-a-uuid', original_app_user_id: OTHER_USER, aliases: [USER] }));
    expect(fake.upserts[1]?.userId).toBe(OTHER_USER);
  });

  it('a well-formed uuid that is not a user is unknown_user', async () => {
    const ev = event({ app_user_id: '44444444-4444-4444-8444-444444444444', original_app_user_id: null, aliases: [] });
    await send(ev);
    expect(fake.event('revenuecat', String(ev.id))?.error).toBe('unknown_user');
  });

  it('unsupported store: recorded with unsupported_store, 200', async () => {
    const ev = event({ store: 'AMAZON' });
    expect((await send(ev)).status).toBe(200);
    expect(fake.upserts).toHaveLength(0);
    expect(fake.event('revenuecat', String(ev.id))).toMatchObject({ processed: true, error: 'unsupported_store' });
  });

  it('duplicate delivery is acknowledged without reprocessing', async () => {
    const ev = event();
    await send(ev);
    const dup = await send(ev);
    expect(await dup.json()).toMatchObject({ duplicate: true });
    expect(fake.upserts).toHaveLength(1);
  });

  it('out-of-order: the snapshot carries event_timestamp_ms so the DB guard can drop the older one', async () => {
    await send(event({ type: 'RENEWAL', event_timestamp_ms: nowMs }));
    await send(event({ type: 'EXPIRATION', event_timestamp_ms: nowMs - 10 * DAY, expiration_at_ms: nowMs - 10 * DAY }));
    expect(fake.upserts.map((u) => u.snapshot.event_at)).toEqual([new Date(nowMs).toISOString(), new Date(nowMs - 10 * DAY).toISOString()]);
    // the emulated last_event_at guard kept the newer, active row
    expect(fake.sb.table('billing_subscriptions')[0]).toMatchObject({ status: 'active' });
  });

  it('transient DB error: 500 and the event stays retryable; the retry succeeds', async () => {
    const ev = event();
    fake.failNextUpsert = true;
    expect((await send(ev)).status).toBe(500);
    expect(fake.event('revenuecat', String(ev.id))).toMatchObject({ processed: false, attempts: 1 });
    expect((await send(ev)).status).toBe(200);
    expect(fake.event('revenuecat', String(ev.id))).toMatchObject({ processed: true, attempts: 2, error: null });
    expect(fake.upserts).toHaveLength(1);
  });

  it('missing expiration on an activating event is recorded as missing_expiration', async () => {
    const ev = event({ expiration_at_ms: null });
    await send(ev);
    expect(fake.event('revenuecat', String(ev.id))?.error).toBe('missing_expiration');
    expect(fake.upserts).toHaveLength(0);
  });
});
