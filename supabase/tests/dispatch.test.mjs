// Job dispatch migration (20261202000100_job_dispatch.sql): jobs -> pg_net -> Trigger.dev, cron sweeps.
// pg_net and vault are stubbed (supabase-stubs.sql): net._test_requests records every http_post.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID as uuid } from 'node:crypto';
import { createDb, createUser, asUser, asAnon, asService } from './harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const db = await createDb({ seed: false });

const U = await createUser(db, { email: 'dispatch@x.test' });
await db.query(`update public.entitlements set plan='pro', store='promotional' where user_id=$1`, [U]);
const asU = (fn) => asUser(db, U, fn);
const sql = (text, params = []) => asU((tx) => tx.query(text, params));
const sup = async (text, params = []) => (await db.query(text, params)).rows;

const course = uuid();
await db.query(`insert into public.courses (id,user_id,name) values ($1,$2,'c')`, [course, U]);

const KEY = 'tr_dev_testkey';
const setSecrets = async () => {
  await db.query(`delete from vault.decrypted_secrets`);
  await db.query(
    `insert into vault.decrypted_secrets (name, decrypted_secret) values ('trigger_api_url','https://api.trigger.test/'),('trigger_secret_key',$1)`,
    [KEY]);
};
const clearSecrets = () => db.query(`delete from vault.decrypted_secrets`);
const requests = async () => sup(`select * from net._test_requests order by id`);
const reset = async () => {
  // isolate tests: settle every leftover job and forget recorded requests
  await db.query(`update public.jobs set status='canceled' where status in ('queued','running')`);
  await db.query(`delete from net._test_requests`);
  await clearSecrets();
};
const job = async (id) => (await sup(`select * from public.jobs where id=$1`, [id]))[0];
const textMaterial = async (title = 'Notes') =>
  (await sql(`select * from public.create_material($1,'text',$2,null,null,'hello world')`, [course, title])).rows[0];
const jobFor = async (materialId) => (await sup(`select * from public.jobs where material_id=$1`, [materialId]))[0];

// the TS mirror: workers/src/lib/contracts.ts
const contracts = readFileSync(join(here, '..', '..', 'workers', 'src', 'lib', 'contracts.ts'), 'utf8');
const TASK_IDS = Object.fromEntries(
  [...contracts.matchAll(/^\s+(\w+): '([a-z-]+)',$/gm)].map((m) => [m[1], m[2]]));

test('private.job_task_id matches taskIdForJob in workers/src/lib/contracts.ts for every kind', async () => {
  assert.deepEqual(Object.keys(TASK_IDS).sort(), ['generatePlan', 'generatePodcast', 'generateStudySet', 'gradeTestAnswer', 'processMaterial']);
  const id = async (kind, input = {}) =>
    (await sup(`select private.job_task_id($1::public.job_kind, $2::jsonb) t`, [kind, JSON.stringify(input)]))[0].t;
  assert.equal(await id('process_material'), TASK_IDS.processMaterial);
  assert.equal(await id('generate_study_set', { kind: 'notes' }), TASK_IDS.generateStudySet);
  assert.equal(await id('generate_study_set', { kind: 'podcast' }), TASK_IDS.generatePodcast);
  assert.equal(await id('generate_study_set'), TASK_IDS.generateStudySet);
  assert.equal(await id('grade_test_answer'), TASK_IDS.gradeTestAnswer);
  assert.equal(await id('generate_plan'), TASK_IDS.generatePlan);
  assert.equal(await id('tutor_reply'), null);
  // the TS switch covers the same set of kinds
  for (const kind of ['process_material', 'generate_study_set', 'grade_test_answer', 'generate_plan', 'tutor_reply']) {
    assert.match(contracts, new RegExp(`case '${kind}':`));
  }
});

test('text material and finish_material_upload dispatch a process-material request', async () => {
  await reset();
  await setSecrets();
  const m = await textMaterial();
  const j = await jobFor(m.id);
  let reqs = await requests();
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].url, 'https://api.trigger.test/api/v1/tasks/process-material/trigger');
  assert.equal(reqs[0].body.payload.jobId, j.id);
  assert.equal(reqs[0].body.options.idempotencyKey, `job:${j.id}`);
  assert.equal(reqs[0].body.options.concurrencyKey, U);
  assert.deepEqual(reqs[0].body.options.tags, [`job:${j.id}`, 'kind:process_material']);
  assert.equal(reqs[0].headers.Authorization, `Bearer ${KEY}`);
  assert.equal(reqs[0].headers['Content-Type'], 'application/json');
  const after = await job(j.id);
  assert.ok(after.dispatched_at);
  assert.equal(after.dispatch_count, 1);
  assert.equal(after.status, 'queued', 'the worker, not the dispatcher, claims the job');

  // file upload path
  const [pdf] = (await sql(`select * from public.create_material($1,'pdf','Up')`, [course])).rows;
  await db.query(
    `insert into storage.objects (bucket_id,name,owner,metadata) values ('materials',$1,$2,'{"size":2048,"mimetype":"application/pdf"}')`,
    [pdf.storage_path, U]);
  assert.equal((await requests()).length, 1, 'create_material for a file queues nothing');
  const [{ f }] = (await sql(`select public.finish_material_upload($1,$2) f`, [pdf.id, pdf.storage_path])).rows;
  reqs = await requests();
  assert.equal(reqs.length, 2);
  assert.equal(reqs[1].body.payload.jobId, f);
  assert.equal((await job(f)).dispatch_count, 1);
});

test('default Trigger.dev URL is used when only the secret key is in the vault', async () => {
  await reset();
  await db.query(`insert into vault.decrypted_secrets (name, decrypted_secret) values ('trigger_secret_key',$1)`, [KEY]);
  await textMaterial('default url');
  const reqs = await requests();
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].url, 'https://api.trigger.dev/api/v1/tasks/process-material/trigger');
});

test('without a vault secret nothing is sent and the job stays queued', async () => {
  await reset();
  const m = await textMaterial('no secret');
  const j = await jobFor(m.id);
  assert.equal((await requests()).length, 0);
  const row = await job(j.id);
  assert.equal(row.status, 'queued');
  assert.equal(row.dispatched_at, null);
  assert.equal(row.dispatch_count, 0);
});

test('send_tutor_message queues a tutor_reply job that is never dispatched', async () => {
  await reset();
  await setSecrets();
  const [{ r }] = (await sql(`select public.send_tutor_message($1,'Explain glycolysis') r`, [course])).rows;
  assert.equal((await job(r.job_id)).kind, 'tutor_reply');
  assert.equal((await requests()).length, 0);
  assert.equal((await sup(`select private.redispatch_jobs() n`))[0].n, 0);
  assert.equal((await requests()).length, 0);
});

test('generate jobs wait for their materials; podcast goes to generate-podcast; concurrency key is batch_id', async () => {
  await reset();
  await setSecrets();
  const [mat] = (await sql(`select * from public.create_material($1,'pdf','Slow')`, [course])).rows;
  await db.query(`update public.materials set status='processing' where id=$1`, [mat.id]);
  await db.query(`delete from net._test_requests`);

  const [{ r }] = (await sql(
    `select public.request_generation($1, array[$2]::uuid[], '[{"kind":"notes"},{"kind":"podcast"}]'::jsonb) r`,
    [course, mat.id])).rows;
  assert.equal(r.items.length, 2);
  assert.equal((await requests()).length, 0, 'material still processing: nothing dispatched');
  for (const it of r.items) assert.equal((await job(it.job_id)).dispatch_count, 0);

  await db.query(`update public.materials set status='ready' where id=$1`, [mat.id]);
  const reqs = await requests();
  assert.equal(reqs.length, 2, 'exactly one request per study set');
  const byJob = Object.fromEntries(reqs.map((q) => [q.body.payload.jobId, q]));
  const notes = r.items.find((i) => i.kind === 'notes');
  const podcast = r.items.find((i) => i.kind === 'podcast');
  assert.match(byJob[notes.job_id].url, /\/api\/v1\/tasks\/generate-study-set\/trigger$/);
  assert.match(byJob[podcast.job_id].url, /\/api\/v1\/tasks\/generate-podcast\/trigger$/);
  for (const q of reqs) {
    assert.equal(q.body.options.concurrencyKey, r.batch_id);
    assert.equal(q.body.options.idempotencyKey, `job:${q.body.payload.jobId}`);
  }

  // settling again does not dispatch jobs that are no longer waiting
  await db.query(`update public.jobs set status='running' where id in ($1,$2)`, [notes.job_id, podcast.job_id]);
  await db.query(`update public.materials set status='failed' where id=$1`, [mat.id]);
  assert.equal((await requests()).length, 2);
});

test('a failed source material also releases waiting generate jobs', async () => {
  await reset();
  await setSecrets();
  const [mat] = (await sql(`select * from public.create_material($1,'pdf','Will fail')`, [course])).rows;
  await db.query(`update public.materials set status='processing' where id=$1`, [mat.id]);
  const [{ r }] = (await sql(`select public.request_generation($1, array[$2]::uuid[], '[{"kind":"quiz"}]'::jsonb) r`, [course, mat.id])).rows;
  assert.equal((await requests()).length, 0);
  await db.query(`update public.materials set status='failed', error='unsupported_file' where id=$1`, [mat.id]);
  const reqs = await requests();
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].body.payload.jobId, r.items[0].job_id);
});

test('redispatch_jobs honours the 2 minute and 5 minute windows', async () => {
  await reset();
  await setSecrets();
  const m = await textMaterial('redispatch');
  const j = await jobFor(m.id);
  await db.query(`delete from net._test_requests`);

  // created just now: too young
  assert.equal((await sup(`select private.redispatch_jobs() n`))[0].n, 0);
  assert.equal((await requests()).length, 0);

  // 3 minutes old but dispatched just now (dispatched_at set at insert): inside the 5 minute window
  await db.query(`update public.jobs set created_at = now() - interval '3 minutes' where id=$1`, [j.id]);
  assert.equal((await sup(`select private.redispatch_jobs() n`))[0].n, 0);

  // dispatched 6 minutes ago: re-sent
  await db.query(`update public.jobs set dispatched_at = now() - interval '6 minutes' where id=$1`, [j.id]);
  assert.equal((await sup(`select private.redispatch_jobs() n`))[0].n, 1);
  let reqs = await requests();
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].body.options.idempotencyKey, `job:${j.id}`);
  assert.equal((await job(j.id)).dispatch_count, 2);

  // never dispatched (no secret at insert time) and older than 2 minutes: sent once the secret exists
  await reset();
  const m2 = await textMaterial('never dispatched');
  const j2 = await jobFor(m2.id);
  await setSecrets();
  await db.query(`update public.jobs set created_at = now() - interval '3 minutes' where id=$1`, [j2.id]);
  assert.equal((await sup(`select private.redispatch_jobs() n`))[0].n, 1);
  reqs = await requests();
  assert.equal(reqs[0].body.payload.jobId, j2.id);

  // running jobs are left alone
  await db.query(`update public.jobs set status='running', dispatched_at = now() - interval '1 hour' where id=$1`, [j2.id]);
  await db.query(`delete from net._test_requests`);
  assert.equal((await sup(`select private.redispatch_jobs() n`))[0].n, 0);
});

test('fail_stale_jobs fails stuck jobs and mirrors the failure onto the target row', async () => {
  await reset();
  // process_material: queued for > 6 hours
  const m = await textMaterial('stale material');
  const pm = await jobFor(m.id);

  // generate_study_set: running with no write for > 2 hours
  const [mat] = (await sql(`select * from public.create_material($1,'pdf','Src')`, [course])).rows;
  await db.query(`update public.materials set status='ready' where id=$1`, [mat.id]);
  const [{ r }] = (await sql(`select public.request_generation($1, array[$2]::uuid[], '[{"kind":"flashcards"}]'::jsonb) r`, [course, mat.id])).rows;
  const gen = r.items[0];
  await db.query(`update public.study_sets set status='generating' where id=$1`, [gen.study_set_id]);
  await db.query(`update public.jobs set status='running' where id=$1`, [gen.job_id]);

  // tutor_reply: pending > 15 minutes
  const [{ r: t }] = (await sql(`select public.send_tutor_message($1,'hello?') r`, [course])).rows;

  // a fresh job that must survive
  const fresh = await textMaterial('fresh');
  const freshJob = await jobFor(fresh.id);

  // backdate. `updated_at` is maintained by a trigger, so disable it while backdating.
  await db.query(`alter table public.jobs disable trigger jobs_updated_at`);
  await db.query(`update public.jobs set created_at = now() - interval '7 hours' where id=$1`, [pm.id]);
  await db.query(`update public.jobs set updated_at = now() - interval '3 hours' where id=$1`, [gen.job_id]);
  await db.query(`update public.jobs set updated_at = now() - interval '20 minutes' where id=$1`, [t.job_id]);
  await db.query(`alter table public.jobs enable trigger jobs_updated_at`);

  const [{ n }] = await sup(`select private.fail_stale_jobs() n`);
  assert.equal(n, 3);

  for (const id of [pm.id, gen.job_id, t.job_id]) {
    const row = await job(id);
    assert.equal(row.status, 'failed');
    assert.match(row.error, /^dispatch_timeout: /);
    assert.ok(row.finished_at);
  }
  assert.equal((await job(freshJob.id)).status, 'queued');

  const [mrow] = await sup(`select status, error from public.materials where id=$1`, [m.id]);
  assert.deepEqual(mrow, { status: 'failed', error: 'dispatch_timeout' });
  const [srow] = await sup(`select status, error from public.study_sets where id=$1`, [gen.study_set_id]);
  assert.deepEqual(srow, { status: 'failed', error: 'dispatch_timeout' });
  const [trow] = await sup(`select status, error from public.tutor_messages where id=$1`, [t.assistant_message_id]);
  assert.deepEqual(trow, { status: 'failed', error: 'dispatch_timeout' });
});

test('fail_stale_jobs marks a submitted test answer failed', async () => {
  await reset();
  const [set] = await sup(`insert into public.study_sets (user_id, course_id, kind, title) values ($1,$2,'written_test','T') returning id`, [U, course]);
  const [q] = await sup(
    `insert into public.test_questions (user_id, study_set_id, position, prompt, points, model_answer, rubric)
     values ($1,$2,1,'Why?',5,'Because','{"key_points":[{"point":"x","points":5}]}'::jsonb) returning id`, [U, set.id]);
  const [att] = await sup(`insert into public.test_attempts (user_id, study_set_id) values ($1,$2) returning id`, [U, set.id]);
  const [ans] = await sup(
    `insert into public.test_answers (user_id, attempt_id, question_id, answer_text, status) values ($1,$2,$3,'because','submitted') returning id`,
    [U, att.id, q.id]);
  const [jb] = await sup(
    `insert into public.jobs (user_id, kind, input, created_at) values ($1,'grade_test_answer',$2::jsonb, now() - interval '7 hours') returning id`,
    [U, JSON.stringify({ test_answer_id: ans.id })]);
  assert.equal((await sup(`select private.fail_stale_jobs() n`))[0].n, 1);
  assert.equal((await job(jb.id)).status, 'failed');
  const [a] = await sup(`select status, graded_at from public.test_answers where id=$1`, [ans.id]);
  assert.equal(a.status, 'failed');
  assert.ok(a.graded_at);
});

test('authenticated and anon cannot execute the dispatch functions; service_role can', async () => {
  const fns = [
    `private.dispatch_job('${uuid()}')`,
    `private.redispatch_jobs()`,
    `private.fail_stale_jobs()`,
    `private.job_task_id('process_material', '{}'::jsonb)`,
  ];
  for (const f of fns) {
    await assert.rejects(sql(`select ${f}`), /permission denied/, `authenticated ${f}`);
    await assert.rejects(asAnon(db, (tx) => tx.query(`select ${f}`)), /permission denied/, `anon ${f}`);
  }
  await asService(db, (tx) => tx.query(`select private.dispatch_job('${uuid()}')`));
  await asService(db, (tx) => tx.query(`select private.redispatch_jobs()`));
});
