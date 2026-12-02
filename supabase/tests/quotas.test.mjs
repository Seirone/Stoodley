// Quota coverage: every gated action of the enforcement matrix (docs/product-logic.md section 2.2) raises
// quota_exceeded on Free (JSON detail {metric,limit,used,plan}, hint 'upgrade') and passes on Pro.
// All calls go through the real RPCs / triggers as an authenticated user.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { createDb, createUser, asUser } from './harness.mjs';

const db = await createDb({ seed: false });
const sup = async (text, params = []) => (await db.query(text, params)).rows;

/** A learner with a course; `plan` 'free' (default entitlement) or 'pro' (entitlements update). */
async function learner(plan) {
  const id = await createUser(db);
  if (plan === 'pro') await db.query(`update public.entitlements set plan='pro', store='promotional' where user_id=$1`, [id]);
  const course = uuid();
  await sup(`insert into public.courses (id,user_id,name) values ($1,$2,'c')`, [course, id]);
  return { id, course, as: (fn) => asUser(db, id, fn) };
}
const call = (u, text, params = []) => u.as((tx) => tx.query(text, params));
const setUsage = (u, metric, used) =>
  sup(`insert into public.usage_counters (user_id,metric,period_start,used)
       values ($1,$2,private.period_start($1,$2::public.usage_metric),$3)
       on conflict (user_id,metric,period_start) do update set used=excluded.used`, [u.id, metric, used]);

async function expectQuota(promise, expected) {
  await assert.rejects(promise, (e) => {
    assert.equal(e.message, 'quota_exceeded');
    assert.deepEqual(JSON.parse(e.detail), expected);
    assert.equal(e.hint, 'upgrade');
    return true;
  });
}

/** A text material ready to generate from (created while the learner still has upload headroom). */
async function readyMaterial(u) {
  const [m] = (await call(u, `select * from public.create_material($1,'text','Src',null,null,'body')`, [u.course])).rows;
  await sup(`update public.materials set status='ready' where id=$1`, [m.id]);
  return m.id;
}
const gen = (u, material, kind) =>
  call(u, `select public.request_generation($1, array[$2]::uuid[], $3::jsonb)`, [u.course, material, JSON.stringify([{ kind }])]);

/** create_material for a file kind + a stored object, ready for finish_material_upload. */
async function pendingUpload(u, kind) {
  const [m] = (await call(u, `select * from public.create_material($1,$2::public.material_kind,'File')`, [u.course, kind])).rows;
  await sup(`insert into storage.objects (bucket_id,name,owner,metadata) values ('materials',$1,$2,'{"size":2048,"mimetype":"application/octet-stream"}')`, [m.storage_path, u.id]);
  return m;
}
const finish = (u, m, seconds = null) =>
  call(u, `select public.finish_material_upload($1,$2,$3)`, [m.id, m.storage_path, seconds]);

test('courses: creating or un-archiving a third active course', async () => {
  const f = await learner('free'); // already has 1
  await call(f, `insert into public.courses (id,name) values ($1,'two')`, [uuid()]);
  await expectQuota(call(f, `insert into public.courses (id,name) values ($1,'three')`, [uuid()]),
    { metric: 'courses', limit: 2, used: 2, plan: 'free' });
  const old = uuid();
  await sup(`insert into public.courses (id,user_id,name,is_archived) values ($1,$2,'old',true)`, [old, f.id]);
  await expectQuota(call(f, `update public.courses set is_archived=false where id=$1`, [old]),
    { metric: 'courses', limit: 2, used: 2, plan: 'free' });

  const p = await learner('pro');
  for (let i = 0; i < 4; i++) await call(p, `insert into public.courses (id,name) values ($1,'x')`, [uuid()]);
  assert.equal((await sup(`select count(*)::int c from public.courses where user_id=$1`, [p.id]))[0].c, 5);
});

test('uploads: create_material (file) and finish_material_upload', async () => {
  const f = await learner('free');
  const pending = await pendingUpload(f, 'pdf');
  await setUsage(f, 'uploads', 5);
  const detail = { metric: 'uploads', limit: 5, used: 5, plan: 'free' };
  await expectQuota(call(f, `select * from public.create_material($1,'pdf','More')`, [f.course]), detail);
  await expectQuota(finish(f, pending), detail);

  const p = await learner('pro');
  const pm = await pendingUpload(p, 'pdf');
  await setUsage(p, 'uploads', 500);
  await call(p, `select * from public.create_material($1,'pdf','More')`, [p.course]);
  await finish(p, pm);
});

test('uploads: typed notes (create_material kind text)', async () => {
  const f = await learner('free');
  await setUsage(f, 'uploads', 5);
  await expectQuota(call(f, `select * from public.create_material($1,'text','N',null,null,'body')`, [f.course]),
    { metric: 'uploads', limit: 5, used: 5, plan: 'free' });
  const p = await learner('pro');
  await setUsage(p, 'uploads', 500);
  await call(p, `select * from public.create_material($1,'text','N',null,null,'body')`, [p.course]);
});

test('lecture_seconds: create_material pre-check and finish_material_upload charge', async () => {
  const f = await learner('free');
  const rec = await pendingUpload(f, 'recording');
  await setUsage(f, 'lecture_seconds', 1500);
  // 600 s on top of 1500 s exceeds 1800 s
  await expectQuota(finish(f, rec, 600), { metric: 'lecture_seconds', limit: 1800, used: 1500, plan: 'free' });
  await finish(f, rec, 300); // exactly the limit: fine
  await expectQuota(call(f, `select * from public.create_material($1,'recording','Again')`, [f.course]),
    { metric: 'lecture_seconds', limit: 1800, used: 1800, plan: 'free' });

  const p = await learner('pro');
  const pr = await pendingUpload(p, 'recording');
  await setUsage(p, 'lecture_seconds', 100000);
  await call(p, `select * from public.create_material($1,'recording','Again')`, [p.course]);
  await finish(p, pr, 3600);
});

test('generations: request_generation (flashcards / quiz / notes)', async () => {
  const f = await learner('free');
  const m = await readyMaterial(f);
  await setUsage(f, 'generations', 10);
  await expectQuota(gen(f, m, 'flashcards'), { metric: 'generations', limit: 10, used: 10, plan: 'free' });
  assert.equal((await sup(`select count(*)::int c from public.study_sets where user_id=$1`, [f.id]))[0].c, 0);

  const p = await learner('pro');
  const pmat = await readyMaterial(p);
  await setUsage(p, 'generations', 1000);
  await gen(p, pmat, 'flashcards');
});

test('podcasts: Free is not included (limit 0), Pro passes', async () => {
  const f = await learner('free');
  const m = await readyMaterial(f);
  await expectQuota(gen(f, m, 'podcast'), { metric: 'podcasts', limit: 0, used: 0, plan: 'free' });
  const p = await learner('pro');
  await gen(p, await readyMaterial(p), 'podcast');
});

test('written_tests: Free is not included (limit 0), Pro passes', async () => {
  const f = await learner('free');
  const m = await readyMaterial(f);
  await expectQuota(gen(f, m, 'written_test'), { metric: 'written_tests', limit: 0, used: 0, plan: 'free' });
  const p = await learner('pro');
  await gen(p, await readyMaterial(p), 'written_test');
});

test('a podcast also needs headroom in generations', async () => {
  const f = await learner('free');
  const m = await readyMaterial(f);
  await setUsage(f, 'generations', 10);
  await expectQuota(gen(f, m, 'podcast'), { metric: 'generations', limit: 10, used: 10, plan: 'free' });
});

test('tutor_messages: send_tutor_message', async () => {
  const f = await learner('free');
  await setUsage(f, 'tutor_messages', 10);
  await expectQuota(call(f, `select public.send_tutor_message($1,'hi')`, [f.course]),
    { metric: 'tutor_messages', limit: 10, used: 10, plan: 'free' });
  const p = await learner('pro');
  await setUsage(p, 'tutor_messages', 1000);
  await call(p, `select public.send_tutor_message($1,'hi')`, [p.course]);
});

test('re-planning is not gated by any quota', async () => {
  const f = await learner('free');
  for (const [metric, used] of [['uploads', 5], ['lecture_seconds', 1800], ['tutor_messages', 10], ['generations', 10]]) {
    await setUsage(f, metric, used);
  }
  const fn = await sup(`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                        where n.nspname='public' and p.proname='request_replan'`);
  if (fn.length) await call(f, `select public.request_replan()`); // exists once the planner migration is applied
});
