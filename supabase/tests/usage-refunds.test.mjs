// Usage refunds + get_usage v2 (20261203000400_usage_refunds.sql, docs/product-logic.md sections 2.3 and 4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { createDb, createUser, asUser, asAnon, asService } from './harness.mjs';

const db = await createDb({ seed: false });
const sup = async (text, params = []) => (await db.query(text, params)).rows;
const refund = async (jobId) => (await asService(db, (tx) => tx.query(`select public.refund_job_usage($1) r`, [jobId]))).rows[0].r;

async function learner(plan = 'free') {
  const id = await createUser(db);
  if (plan === 'pro') await db.query(`update public.entitlements set plan='pro', store='promotional' where user_id=$1`, [id]);
  const course = uuid();
  await sup(`insert into public.courses (id,user_id,name) values ($1,$2,'c')`, [course, id]);
  const as = (fn) => asUser(db, id, fn);
  return { id, course, as, call: (text, params = []) => as((tx) => tx.query(text, params)) };
}
const used = async (u, metric) =>
  Number((await sup(`select coalesce(sum(used),0) n from public.usage_counters where user_id=$1 and metric=$2`, [u.id, metric]))[0].n);
const job = async (id) => (await sup(`select * from public.jobs where id=$1`, [id]))[0];
const fail = (id, error = 'internal_error: boom') => sup(`update public.jobs set status='failed', error=$2, finished_at=now() where id=$1`, [id, error]);
const today = async () => (await sup(`select private.period_start(null,'generations')::text d`))[0].d;
const monthStart = async () => (await sup(`select private.period_start(null,'uploads')::text d`))[0].d;

async function upload(u, kind = 'pdf', seconds = null) {
  const [m] = (await u.call(`select * from public.create_material($1,$2::public.material_kind,'File')`, [u.course, kind])).rows;
  await sup(`insert into storage.objects (bucket_id,name,owner,metadata) values ('materials',$1,$2,'{"size":2048,"mimetype":"application/octet-stream"}')`, [m.storage_path, u.id]);
  const [{ j }] = (await u.call(`select public.finish_material_upload($1,$2,$3) j`, [m.id, m.storage_path, seconds])).rows;
  return j;
}
async function generate(u, kind) {
  const [m] = (await u.call(`select * from public.create_material($1,'text','Src',null,null,'body')`, [u.course])).rows;
  await sup(`update public.materials set status='ready' where id=$1`, [m.id]);
  const [{ r }] = (await u.call(`select public.request_generation($1, array[$2]::uuid[], $3::jsonb) r`, [u.course, m.id, JSON.stringify([{ kind }])])).rows;
  return r.items[0].job_id;
}
async function tutor(u) {
  const [{ r }] = (await u.call(`select public.send_tutor_message($1,'hello') r`, [u.course])).rows;
  return r.job_id;
}
const metricsOf = (j) => (j.usage_charges ?? []).map((c) => `${c.metric}:${c.amount}`).sort();

// ---------------------------------------------------------------- snapshot at insert

test('charges are snapshotted per job kind', async () => {
  const u = await learner('pro'); // pro: nothing blocks, counters are still bumped
  const ps = await sup(`select private.period_start($1,'uploads')::text uploads, private.period_start($1,'generations')::text gen`, [u.id]);

  const up = await job(await upload(u, 'pdf'));
  assert.deepEqual(up.usage_charges, [{ metric: 'uploads', amount: 1, period_start: ps[0].uploads }]);

  const [t] = (await u.call(`select * from public.create_material($1,'text','Notes',null,null,'body')`, [u.course])).rows;
  const textJob = (await sup(`select * from public.jobs where material_id=$1`, [t.id]))[0];
  assert.deepEqual(metricsOf(textJob), ['uploads:1']);

  const rec = await job(await upload(u, 'recording', 600));
  assert.deepEqual(metricsOf(rec), ['lecture_seconds:600']);
  assert.equal(rec.usage_charges[0].period_start, ps[0].uploads);

  assert.deepEqual(metricsOf(await job(await generate(u, 'flashcards'))), ['generations:1']);
  const pod = await job(await generate(u, 'podcast'));
  assert.deepEqual(metricsOf(pod), ['generations:1', 'podcasts:1']);
  assert.equal(pod.usage_charges.find((c) => c.metric === 'generations').period_start, ps[0].gen);
  assert.deepEqual(metricsOf(await job(await generate(u, 'written_test'))), ['generations:1', 'written_tests:1']);
  assert.deepEqual(metricsOf(await job(await tutor(u))), ['tutor_messages:1']);
});

test('jobs that charge nothing get an empty array; an explicit value is kept', async () => {
  const u = await learner();
  const [a] = await sup(`insert into public.jobs (user_id,kind,input) values ($1,'generate_plan','{}') returning *`, [u.id]);
  assert.deepEqual(a.usage_charges, []);
  const [b] = await sup(`insert into public.jobs (user_id,kind,input,usage_charges) values ($1,'tutor_reply','{}','[]') returning *`, [u.id]);
  assert.deepEqual(b.usage_charges, [], 'explicit [] means "not charged"');
  await fail(b.id);
  assert.equal((await refund(b.id)).refunded, true, 'a refund of an empty charge list is a harmless no-op');
});

// ---------------------------------------------------------------- refunds

test('a failed job is refunded exactly once', async () => {
  const u = await learner('pro');
  const j = await generate(u, 'podcast');
  assert.deepEqual([await used(u, 'generations'), await used(u, 'podcasts')], [1, 1]);
  await fail(j);
  const r = await refund(j);
  assert.equal(r.refunded, true);
  assert.deepEqual([await used(u, 'generations'), await used(u, 'podcasts')], [0, 0]);
  assert.ok((await job(j)).usage_refunded_at);
  assert.deepEqual(await refund(j), { refunded: false, reason: 'already_refunded' });
  assert.deepEqual([await used(u, 'generations'), await used(u, 'podcasts')], [0, 0]);
});

test('each charged kind is refunded to its own counter', async () => {
  const u = await learner('pro');
  const jobs = {
    uploads: await upload(u, 'pdf'),
    lecture_seconds: await upload(u, 'recording', 600),
    tutor_messages: await tutor(u),
    written_tests: await generate(u, 'written_test'),
  };
  assert.equal(await used(u, 'lecture_seconds'), 600);
  for (const j of Object.values(jobs)) { await fail(j); await refund(j); }
  for (const m of ['uploads', 'lecture_seconds', 'tutor_messages', 'written_tests', 'generations']) {
    assert.equal(await used(u, m), m === 'uploads' ? 1 : 0, m); // 1: the text material of generate() is a real upload
  }
});

test('not refunded: learner-caused codes, canceled, succeeded, queued, running, unknown job', async () => {
  const u = await learner('pro');
  const cases = [
    ['quota_exceeded', (id) => fail(id, 'quota_exceeded: real length is longer')],
    ['not_found', (id) => fail(id, 'not_found: material deleted')],
    ['content_refused', (id) => fail(id, 'content_refused: nope')],
    ['invalid_settings', (id) => fail(id, 'invalid_settings: bad voice')],
    ['canceled', (id) => sup(`update public.jobs set status='canceled' where id=$1`, [id])],
    ['succeeded', (id) => sup(`update public.jobs set status='succeeded' where id=$1`, [id])],
    ['queued', async () => {}],
    ['running', (id) => sup(`update public.jobs set status='running' where id=$1`, [id])],
  ];
  for (const [name, prepare] of cases) {
    const j = await tutor(u);
    const before = await used(u, 'tutor_messages');
    await prepare(j);
    const r = await refund(j);
    assert.equal(r.refunded, false, name);
    assert.equal(await used(u, 'tutor_messages'), before, `${name}: counter untouched`);
    assert.equal((await job(j)).usage_refunded_at, null, name);
  }
  assert.deepEqual(await refund(uuid()), { refunded: false, reason: 'not_found' });
  // reasons
  const j1 = await tutor(u); await fail(j1, 'not_found: x');
  assert.deepEqual(await refund(j1), { refunded: false, reason: 'not_refundable', code: 'not_found' });
  const j2 = await tutor(u);
  assert.deepEqual(await refund(j2), { refunded: false, reason: 'not_failed' });
});

test('other failure codes (dispatch_timeout, output_invalid, no code) are refunded', async () => {
  const u = await learner('pro');
  for (const error of ['dispatch_timeout: no worker', 'output_invalid: bad json', 'plain message without a code']) {
    const j = await tutor(u);
    const before = await used(u, 'tutor_messages');
    await fail(j, error);
    assert.equal((await refund(j)).refunded, true, error);
    assert.equal(await used(u, 'tutor_messages'), before - 1, error);
  }
});

test('month rollover: the refund goes to the period that was charged', async () => {
  const u = await learner('pro');
  const j = await upload(u, 'pdf');
  // pretend the charge happened last month: move the counter and the snapshot back, and add this month's usage
  const [{ prev }] = await sup(`select (private.period_start($1,'uploads') - interval '1 month')::date::text prev`, [u.id]);
  await sup(`update public.usage_counters set period_start=$2::date, used=3 where user_id=$1 and metric='uploads'`, [u.id, prev]);
  await sup(`update public.jobs set usage_charges = jsonb_set(usage_charges, '{0,period_start}', to_jsonb($2::text)) where id=$1`, [j, prev]);
  await sup(`insert into public.usage_counters (user_id,metric,period_start,used) values ($1,'uploads',private.period_start($1,'uploads'),2)`, [u.id]);
  await fail(j);
  await refund(j);
  const rows = await sup(`select period_start::text p, used::int n from public.usage_counters where user_id=$1 and metric='uploads' order by period_start`, [u.id]);
  assert.deepEqual(rows, [{ p: prev, n: 2 }, { p: await monthStart(), n: 2 }]);
});

test('a refund never takes a counter below zero', async () => {
  const u = await learner('pro');
  const j = await upload(u, 'recording', 600);
  await sup(`update public.usage_counters set used=100 where user_id=$1 and metric='lecture_seconds'`, [u.id]);
  await fail(j);
  assert.equal((await refund(j)).refunded, true);
  assert.equal(await used(u, 'lecture_seconds'), 0);
  // missing counter row (period purged): no error, still marked refunded
  const j2 = await tutor(u);
  await sup(`delete from public.usage_counters where user_id=$1 and metric='tutor_messages'`, [u.id]);
  await fail(j2);
  assert.equal((await refund(j2)).refunded, true);
  assert.equal(await used(u, 'tutor_messages'), 0);
});

test('refunded usage frees quota again on Free', async () => {
  const u = await learner('free');
  await sup(`insert into public.usage_counters (user_id,metric,period_start,used) values ($1,'tutor_messages',private.period_start($1,'tutor_messages'),9)`, [u.id]);
  const j = await tutor(u); // 10 of 10
  await assert.rejects(u.call(`select public.send_tutor_message($1,'again')`, [u.course]), /quota_exceeded/);
  await fail(j);
  await refund(j);
  await u.call(`select public.send_tutor_message($1,'again')`, [u.course]);
});

// ---------------------------------------------------------------- fail_stale_jobs

test('fail_stale_jobs refunds the jobs it fails, once', async () => {
  const u = await learner('pro');
  const stale = await tutor(u);
  const fresh = await tutor(u);
  assert.equal(await used(u, 'tutor_messages'), 2);
  await sup(`alter table public.jobs disable trigger jobs_updated_at`);
  await sup(`update public.jobs set updated_at = now() - interval '20 minutes' where id=$1`, [stale]);
  await sup(`alter table public.jobs enable trigger jobs_updated_at`);
  const [{ n }] = await sup(`select private.fail_stale_jobs() n`);
  assert.equal(n, 1);
  assert.equal(await used(u, 'tutor_messages'), 1);
  const row = await job(stale);
  assert.equal(row.status, 'failed');
  assert.match(row.error, /^dispatch_timeout: /);
  assert.ok(row.usage_refunded_at);
  assert.equal((await job(fresh)).usage_refunded_at, null);
  assert.equal((await sup(`select private.fail_stale_jobs() n`))[0].n, 0);
  assert.equal(await used(u, 'tutor_messages'), 1);
});

// ---------------------------------------------------------------- get_usage v2

test('get_usage v2 on Free: remaining, resets_at, month_used, is_trial', async () => {
  const u = await learner('free');
  await u.call(`select public.send_tutor_message($1,'a')`, [u.course]);
  await u.call(`select public.send_tutor_message($1,'b')`, [u.course]);
  await u.call(`select * from public.create_material($1,'text','N',null,null,'body')`, [u.course]);
  const usage = (await u.call(`select public.get_usage() u`)).rows[0].u;
  assert.equal(usage.plan, 'free');
  assert.equal(usage.is_trial, false);
  const m = usage.metrics;
  assert.deepEqual([m.tutor_messages.used, m.tutor_messages.limit, m.tutor_messages.remaining, m.tutor_messages.month_used], [2, 10, 8, 2]);
  assert.deepEqual([m.uploads.used, m.uploads.limit, m.uploads.remaining, m.uploads.month_used], [1, 5, 4, 1]);
  assert.deepEqual([m.podcasts.limit, m.podcasts.remaining], [0, 0]);
  assert.equal(m.lecture_seconds.remaining, 1800);
  // courses: counted live, no reset time
  assert.deepEqual([m.courses.used, m.courses.limit, m.courses.remaining, m.courses.month_used, m.courses.period, m.courses.resets_at], [1, 2, 1, 1, 'total', null]);
  // resets_at: next UTC midnight (day) / first of next month (month)
  const [exp] = await sup(`select ((now() at time zone 'UTC')::date + 1)::timestamp at time zone 'UTC' d,
                                  (date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC' mo`);
  assert.equal(new Date(m.tutor_messages.resets_at).getTime(), new Date(exp.d).getTime());
  assert.equal(new Date(m.uploads.resets_at).getTime(), new Date(exp.mo).getTime());
});

test('get_usage v2: month_used sums the daily counters of the month; pro is unlimited', async () => {
  const u = await learner('pro');
  const d = await today();
  const first = await monthStart();
  await sup(`insert into public.usage_counters (user_id,metric,period_start,used) values ($1,'generations',$2::date,4)`, [u.id, d]);
  if (first !== d) await sup(`insert into public.usage_counters (user_id,metric,period_start,used) values ($1,'generations',$2::date,6)`, [u.id, first]);
  await sup(`insert into public.usage_counters (user_id,metric,period_start,used) values ($1,'generations',($2::date - interval '1 month')::date,50)`, [u.id, first]);
  const m = (await u.call(`select public.get_usage() u`)).rows[0].u.metrics.generations;
  assert.equal(m.used, 4);
  assert.equal(m.month_used, first === d ? 4 : 10, 'last month is excluded');
  assert.equal(m.limit, null);
  assert.equal(m.remaining, null);
});

test('get_usage v2 keeps the v1 fields', async () => {
  const u = await learner('pro');
  const usage = (await u.call(`select public.get_usage() u`)).rows[0].u;
  for (const k of ['plan', 'billing_period', 'store', 'status', 'current_period_end', 'will_renew', 'metrics']) assert.ok(k in usage, k);
  for (const k of ['used', 'limit', 'period']) assert.ok(k in usage.metrics.uploads, k);
  assert.equal(Object.keys(usage.metrics).length, 7);
});

// ---------------------------------------------------------------- privileges

test('learners and anon cannot execute the refund functions; service role can', async () => {
  const u = await learner('pro');
  const j = await tutor(u);
  await fail(j);
  await assert.rejects(u.call(`select public.refund_job_usage($1)`, [j]), /permission denied/);
  await assert.rejects(u.call(`select private.refund_job_usage($1)`, [j]), /permission denied/);
  await assert.rejects(asAnon(db, (tx) => tx.query(`select public.refund_job_usage($1)`, [j])), /permission denied/);
  assert.equal((await job(j)).usage_refunded_at, null);
  assert.equal((await refund(j)).refunded, true);
});

test('learners cannot write the snapshot columns', async () => {
  const u = await learner();
  const j = await tutor(u);
  await assert.rejects(u.call(`update public.jobs set usage_refunded_at=null, usage_charges='[]' where id=$1`, [j]), /permission denied|row-level security|violates/);
});
