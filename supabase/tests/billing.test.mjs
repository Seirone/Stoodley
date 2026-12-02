// Phase 3 billing (supabase/migrations/20261203000100_billing.sql, docs/product-logic.md section 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createDb, createUser, asUser, asService, MIGRATIONS_DIR } from './harness.mjs';

const db = await createDb({ seed: false });
const sup = async (text, params = []) => (await db.query(text, params)).rows;
const svc = (text, params = []) => asService(db, (tx) => tx.query(text, params));
const upsert = (user, sub) =>
  svc(`select * from public.billing_upsert_subscription($1,$2::jsonb)`, [user, JSON.stringify(sub)]).then((r) => r.rows[0]);
const ent = async (user) => (await sup(`select * from public.entitlements where user_id=$1`, [user]))[0];
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const DAY = 86400000;
const snap = (over = {}) => ({
  provider: 'stripe',
  external_id: 'sub_' + uuid(),
  store: 'stripe',
  product_id: 'price_m',
  billing_period: 'monthly',
  status: 'active',
  is_trial: false,
  period_end: iso(10 * DAY),
  will_renew: true,
  environment: 'production',
  event_at: iso(0),
  ...over,
});

test('begin/finish event idempotency', async () => {
  const u = await createUser(db);
  const begin = (id, user = null) =>
    svc(`select public.billing_begin_event('stripe',$1,'x','{"a":1}'::jsonb,$2) r`, [id, user]).then((r) => r.rows[0].r);
  assert.equal(await begin('evt_1', u), true);
  assert.equal((await sup(`select attempts from public.billing_events where id='evt_1'`))[0].attempts, 1);
  // not processed yet: re-delivery is processed again, attempts + 1
  await svc(`select public.billing_finish_event('stripe','evt_1','boom',false)`);
  assert.equal((await sup(`select processed_at from public.billing_events where id='evt_1'`))[0].processed_at, null);
  assert.equal(await begin('evt_1'), true);
  const row = (await sup(`select attempts, error, user_id from public.billing_events where id='evt_1'`))[0];
  assert.equal(row.attempts, 2);
  assert.equal(row.error, null);
  assert.equal(row.user_id, u); // kept when the retry does not know the user
  await svc(`select public.billing_finish_event('stripe','evt_1',null,true)`);
  assert.ok((await sup(`select processed_at from public.billing_events where id='evt_1'`))[0].processed_at);
  assert.equal(await begin('evt_1'), false); // duplicate of a processed event
  assert.equal((await sup(`select attempts from public.billing_events where id='evt_1'`))[0].attempts, 2);
  // ids are unique per provider
  assert.equal((await svc(`select public.billing_begin_event('revenuecat','evt_1','x','{}'::jsonb) r`)).rows[0].r, true);
  // unknown user id is stored as null, invalid input rejected
  assert.equal((await svc(`select public.billing_begin_event('stripe','evt_2','x','{}'::jsonb,$1) r`, [uuid()])).rows[0].r, true);
  assert.equal((await sup(`select user_id from public.billing_events where id='evt_2'`))[0].user_id, null);
  await assert.rejects(svc(`select public.billing_begin_event('paypal','e','x','{}'::jsonb)`), /invalid_event/);
  await assert.rejects(svc(`select public.billing_begin_event('stripe','','x','{}'::jsonb)`), /invalid_event/);
  // finish records an error and an unknown user is ignored
  await svc(`select public.billing_finish_event('stripe','evt_2','unknown_customer',true,$1)`, [uuid()]);
  const r2 = (await sup(`select error, processed_at from public.billing_events where id='evt_2'`))[0];
  assert.equal(r2.error, 'unknown_customer');
  assert.ok(r2.processed_at);
});

test('upsert makes the user Pro, recompute copies the winner', async () => {
  const u = await createUser(db);
  assert.equal((await ent(u)).plan, 'free');
  const s = snap({ is_trial: true });
  const e = await upsert(u, s);
  assert.equal(e.plan, 'pro');
  assert.equal(e.store, 'stripe');
  assert.equal(e.is_trial, true);
  assert.equal(e.stripe_subscription_id, s.external_id);
  assert.equal(e.status, 'active');
  assert.equal(new Date(e.current_period_end).getTime(), new Date(s.period_end).getTime());
  const e2 = await upsert(u, { ...s, status: 'expired', event_at: iso(1000) });
  assert.equal(e2.plan, 'free');
  assert.equal(e2.status, 'expired');
  assert.equal((await upsert(u, { ...s, status: 'canceled', will_renew: false, event_at: iso(2000) })).plan, 'pro');
  assert.equal((await upsert(u, { ...s, status: 'canceled', period_end: iso(-1000), event_at: iso(3000) })).plan, 'free');
  assert.equal((await upsert(u, { ...s, status: 'grace_period', event_at: iso(4000) })).plan, 'pro');
  assert.equal((await upsert(u, { ...s, status: 'billing_issue', event_at: iso(5000) })).plan, 'free');
});

test('out-of-order snapshot never overwrites a newer one', async () => {
  const u = await createUser(db);
  const s = snap();
  await upsert(u, { ...s, status: 'active', event_at: iso(10000) });
  const e = await upsert(u, { ...s, status: 'expired', event_at: iso(5000) });
  assert.equal(e.plan, 'pro');
  assert.equal((await sup(`select status from public.billing_subscriptions where external_id=$1`, [s.external_id]))[0].status, 'active');
  assert.equal((await upsert(u, { ...s, status: 'expired', event_at: iso(20000) })).plan, 'free');
});

test('recompute prefers the effective subscription with the latest end; both stores', async () => {
  const u = await createUser(db);
  const stripe = snap({ period_end: iso(-DAY), status: 'expired' });
  const apple = snap({
    provider: 'revenuecat', store: 'app_store', external_id: 'tx_1', product_id: 'stoodley_pro_yearly',
    billing_period: 'yearly', period_end: iso(30 * DAY),
  });
  await upsert(u, stripe);
  assert.equal((await ent(u)).plan, 'free');
  const e = await upsert(u, apple);
  assert.equal(e.plan, 'pro');
  assert.equal(e.store, 'app_store');
  assert.equal(e.billing_period, 'yearly');
  assert.equal(e.stripe_subscription_id, null);
  const play = snap({ provider: 'revenuecat', store: 'play_store', external_id: 'gp_1', period_end: iso(60 * DAY) });
  assert.equal((await upsert(u, play)).store, 'play_store');
  const late = snap({ status: 'expired', period_end: iso(500 * DAY) });
  assert.notEqual((await upsert(u, late)).store, 'stripe');
});

test('promotional grant', async () => {
  const u = await createUser(db);
  const e = (await svc(`select * from public.billing_grant_promotional($1,null,'app review')`, [u])).rows[0];
  assert.equal(e.plan, 'pro');
  assert.equal(e.store, 'promotional');
  assert.equal(e.current_period_end, null);
  const e2 = (await svc(`select * from public.billing_grant_promotional($1,$2,'app review')`, [u, iso(-DAY)])).rows[0];
  assert.equal(e2.plan, 'free');
  const e3 = (await svc(`select * from public.billing_grant_promotional($1,$2,'')`, [u, iso(DAY)])).rows[0];
  assert.equal(e3.plan, 'pro');
});

test('transfer moves subscriptions and recomputes both users', async () => {
  const a = await createUser(db);
  const b = await createUser(db);
  await upsert(a, snap({ provider: 'revenuecat', store: 'app_store', external_id: 'tx_t' }));
  assert.equal((await ent(a)).plan, 'pro');
  const n = (await svc(`select public.billing_transfer_subscriptions('revenuecat',$1,$2) n`, [a, b])).rows[0].n;
  assert.equal(n, 1);
  assert.equal((await ent(a)).plan, 'free');
  assert.equal((await ent(b)).plan, 'pro');
  await assert.rejects(svc(`select public.billing_transfer_subscriptions('revenuecat',$1,$2)`, [b, uuid()]), /user_not_found/);
  // upserting an existing external id for another user moves it and recomputes the old owner
  await upsert(a, snap({ provider: 'revenuecat', store: 'app_store', external_id: 'tx_t', event_at: iso(5000) }));
  assert.equal((await ent(b)).plan, 'free');
  assert.equal((await ent(a)).plan, 'pro');
});

test('link stripe customer: conflict and unknown user', async () => {
  const a = await createUser(db);
  const b = await createUser(db);
  await svc(`select public.billing_link_stripe_customer($1,'cus_1')`, [a]);
  assert.equal((await ent(a)).stripe_customer_id, 'cus_1');
  await svc(`select public.billing_link_stripe_customer($1,'cus_1')`, [a]); // idempotent
  await assert.rejects(svc(`select public.billing_link_stripe_customer($1,'cus_1')`, [b]), /customer_in_use/);
  await assert.rejects(svc(`select public.billing_link_stripe_customer($1,'cus_2')`, [uuid()]), /user_not_found/);
});

test('unknown user and invalid snapshot', async () => {
  await assert.rejects(upsert(uuid(), snap()), /user_not_found/);
  const u = await createUser(db);
  await assert.rejects(upsert(u, { ...snap(), external_id: '' }), /invalid_subscription/);
  await assert.rejects(upsert(null, snap()), /user_not_found/);
});

test('legacy backfill: pre-existing Pro entitlements survive a recompute', async () => {
  const fresh = await createDb({ seed: false, migrations: false });
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  const idx = files.indexOf('20261203000100_billing.sql');
  for (const f of files.slice(0, idx)) await fresh.exec(readFileSync(`${MIGRATIONS_DIR}/${f}`, 'utf8'));
  const u1 = await createUser(fresh);
  const u2 = await createUser(fresh);
  await fresh.query(
    `update public.entitlements set plan='pro', store='app_store', status='active', current_period_end=now()+interval '20 days', will_renew=true where user_id=$1`,
    [u1],
  );
  await fresh.query(`update public.entitlements set plan='pro', store='promotional' where user_id=$1`, [u2]);
  await fresh.exec(readFileSync(`${MIGRATIONS_DIR}/20261203000100_billing.sql`, 'utf8'));
  const subs = (await fresh.query(`select user_id, store, provider from public.billing_subscriptions order by store`)).rows;
  assert.equal(subs.length, 2);
  for (const u of [u1, u2]) {
    const e = (await fresh.query(`select * from private.recompute_entitlement($1)`, [u])).rows[0];
    assert.equal(e.plan, 'pro');
  }
});

test('RLS: learner reads own subscriptions, cannot write or call billing RPCs', async () => {
  const a = await createUser(db);
  const b = await createUser(db);
  await upsert(a, snap());
  await upsert(b, snap());
  const own = (await asUser(db, a, (tx) => tx.query(`select user_id from public.billing_subscriptions`))).rows;
  assert.equal(own.length, 1);
  assert.equal(own[0].user_id, a);
  await assert.rejects(
    asUser(db, a, (tx) =>
      tx.query(`insert into public.billing_subscriptions (user_id,provider,external_id,store,status,period_end) values ($1,'stripe','x','stripe','active',now())`, [a])),
    /permission denied/,
  );
  await assert.rejects(asUser(db, a, (tx) => tx.query(`update public.billing_subscriptions set status='active'`)), /permission denied/);
  await assert.rejects(asUser(db, a, (tx) => tx.query(`select public.billing_upsert_subscription($1,'{}'::jsonb)`, [a])), /permission denied/);
  await assert.rejects(asUser(db, a, (tx) => tx.query(`select public.billing_begin_event('stripe','z','x','{}'::jsonb)`)), /permission denied/);
  await assert.rejects(asUser(db, a, (tx) => tx.query(`select public.billing_grant_promotional($1,null,'x')`, [a])), /permission denied/);
  await assert.rejects(asUser(db, a, (tx) => tx.query(`select * from public.billing_events`)), /permission denied/);
  await assert.rejects(asUser(db, a, (tx) => tx.query(`update public.entitlements set plan='pro', store='stripe'`)), /permission denied/);
});
