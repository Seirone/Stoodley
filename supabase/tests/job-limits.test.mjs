// Phase 2 fixes (20261202000200_job_limits_live_tokens.sql): F9 job limits, F7 live token mints.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { createDb, createUser, asUser } from './harness.mjs';

const db = await createDb({ seed: false });
const U = await createUser(db, { email: 'limits@x.test' });
await db.query(`update public.entitlements set plan='pro', store='promotional' where user_id=$1`, [U]);
const sql = (text, params = []) => asUser(db, U, (tx) => tx.query(text, params));
const sup = async (text, params = []) => (await db.query(text, params)).rows;

const course = uuid();
await db.query(`insert into public.courses (id,user_id,name) values ($1,$2,'c')`, [course, U]);

test('tutor_reply (no worker) does not count toward the 20-job limit; generate_plan does (F9, Phase 3)', async () => {
  await db.query(`delete from public.jobs`);
  for (let i = 0; i < 25; i++) {
    await db.query(`insert into public.jobs (user_id, kind, input) values ($1,'tutor_reply','{}')`, [U]);
  }
  // 25 orphan jobs are open, yet an upload is still accepted
  const [m] = (await sql(`select * from public.create_material($1,'text','Notes',null,null,'hello world')`, [course])).rows;
  assert.ok(m.id);
  // generate_plan now has a Trigger.dev task, so queued plan jobs count
  await db.query(`delete from public.jobs`);
  for (let i = 0; i < 20; i++) {
    await db.query(`insert into public.jobs (user_id, kind, input) values ($1,'generate_plan','{}')`, [U]);
  }
  await assert.rejects(sql(`select * from public.create_material($1,'text','Notes plan',null,null,'hello world')`, [course]), /too_many_jobs/);
  // real jobs still hit the limit
  await db.query(`delete from public.jobs`);
  for (let i = 0; i < 19; i++) {
    await db.query(`insert into public.jobs (user_id, kind, input) values ($1,'process_material','{}')`, [U]);
  }
  await sql(`select * from public.create_material($1,'text','Notes 2',null,null,'hello world')`, [course]); // 20th
  await assert.rejects(sql(`select * from public.create_material($1,'text','Notes 3',null,null,'hello world')`, [course]), /too_many_jobs/);
});

test('redispatch stops after 12 sends, re-sends generate_plan and skips tutor_reply (F9, Phase 3)', async () => {
  await db.query(`delete from public.jobs`);
  const old = `now() - interval '1 hour'`;
  const ids = {};
  for (const [name, kind, count] of [['tutor', 'tutor_reply', 0], ['plan', 'generate_plan', 0], ['spentplan', 'generate_plan', 12], ['spent', 'process_material', 12], ['fresh', 'process_material', 3]]) {
    const id = uuid();
    ids[name] = id;
    await db.query(
      `insert into public.jobs (id, user_id, kind, input, created_at, dispatch_count, dispatched_at) values ($1,$2,$3,'{}',${old},$4,${old})`,
      [id, U, kind, count]);
  }
  await db.query(`delete from net._test_requests`);
  await db.query(`delete from vault.decrypted_secrets`);
  await db.query(`insert into vault.decrypted_secrets (name, decrypted_secret) values ('trigger_secret_key','k')`);
  const [{ n }] = await sup(`select private.redispatch_jobs() n`);
  assert.equal(n, 2);
  const count = async (name) => (await sup(`select dispatch_count from public.jobs where id=$1`, [ids[name]]))[0].dispatch_count;
  assert.equal(await count('fresh'), 4);
  assert.equal(await count('plan'), 1);
  assert.equal(await count('spent'), 12);
  assert.equal(await count('spentplan'), 12);
  assert.equal(await count('tutor'), 0);
  const sent = await sup(`select * from net._test_requests`);
  assert.ok(sent.some((r) => String(r.url).endsWith('/api/v1/tasks/generate-plan/trigger')), 'generate-plan task triggered');
});

test('reserve_live_token: cooldown, per-material and per-user limits, only for the owner (F7)', async () => {
  await db.query(`delete from public.jobs`);
  const mk = async () => {
    const [m] = (await sql(`select * from public.create_material($1,'recording','Lecture')`, [course])).rows;
    return m.id;
  };
  const reserve = (id) => sql(`select public.reserve_live_token($1) r`, [id]);
  const rewind = (id) => db.query(`update public.materials set live_token_last_at = now() - interval '1 minute' where id=$1`, [id]);

  const a = await mk();
  assert.deepEqual((await reserve(a)).rows[0].r, { mints: 1, max_mints: 10 });
  await assert.rejects(reserve(a), /too_many_tokens/); // cooldown
  for (let i = 2; i <= 10; i++) {
    await rewind(a);
    assert.equal((await reserve(a)).rows[0].r.mints, i);
  }
  await rewind(a);
  await assert.rejects(reserve(a), /too_many_tokens/); // 11th on one material

  // per learner: 4 materials x 10 = 40 in 24 h
  for (let n = 0; n < 3; n++) {
    const id = await mk();
    await db.query(`update public.materials set live_token_mints = 10 where id=$1`, [id]);
  }
  const last = await mk();
  await assert.rejects(reserve(last), /too_many_tokens/);

  // someone else's material, wrong kind
  const other = await createUser(db, { email: 'other@x.test' });
  await assert.rejects(asUser(db, other, (tx) => tx.query(`select public.reserve_live_token($1)`, [last])), /material_not_found/);
  const [t] = (await sql(`select * from public.create_material($1,'text','Typed',null,null,'hello world')`, [course])).rows;
  await assert.rejects(reserve(t.id), /not_recording|too_many_tokens/);
});
