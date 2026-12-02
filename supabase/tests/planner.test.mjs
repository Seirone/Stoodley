// Phase 3 planner migration (20261203000200_planner.sql): re-plan triggers and RPCs, plan writes, FSRS bounds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { createDb, createUser, asUser, asService } from './harness.mjs';

const db = await createDb({ seed: false });
const sup = async (text, params = []) => (await db.query(text, params)).rows;
const asU = (u, text, params = []) => asUser(db, u, (tx) => tx.query(text, params));

async function learner(email) {
  const id = await createUser(db, { email });
  const course = uuid();
  await db.query(`insert into public.courses (id,user_id,name) values ($1,$2,'Biology')`, [course, id]);
  return { id, course };
}
const planJobs = (u) => sup(`select * from public.jobs where user_id=$1 and kind='generate_plan' order by created_at, id`, [u]);
const clearJobs = (u) => db.query(`delete from public.jobs where user_id=$1`, [u]);
const addExam = async (u, course, { days = 20, planner = true } = {}) => {
  const id = uuid();
  await db.query(
    `insert into public.exams (id,user_id,course_id,name,starts_at,add_to_planner) values ($1,$2,$3,'Final', now() + ($4 || ' days')::interval, $5)`,
    [id, u, course, String(days), planner]);
  return id;
};

test('job_has_worker: only tutor_reply is produced outside Trigger.dev', async () => {
  const [r] = await sup(`select private.job_has_worker('generate_plan') plan, private.job_has_worker('tutor_reply') tutor,
    private.job_has_worker('process_material') pm`);
  assert.deepEqual(r, { plan: true, tutor: false, pm: true });
});

test('enqueue_replan queues one job and dedupes while one is queued', async () => {
  const L = await learner('replan@x.test');
  const a = (await sup(`select private.enqueue_replan($1,'manual') id`, [L.id]))[0].id;
  const b = (await sup(`select private.enqueue_replan($1,'daily') id`, [L.id]))[0].id;
  assert.equal(a, b);
  const jobs = await planJobs(L.id);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].input, { exam_id: null, reason: 'manual' });
  // once it is running a new one may be queued
  await db.query(`update public.jobs set status='running' where id=$1`, [a]);
  const c = (await sup(`select private.enqueue_replan($1,'daily',null) id`, [L.id]))[0].id;
  assert.notEqual(c, a);
});

test('exam delete queues a re-plan only for a future planner exam', async () => {
  const L = await learner('examdel@x.test');
  const planned = await addExam(L.id, L.course);
  const manualOnly = await addExam(L.id, L.course, { planner: false });
  const past = await addExam(L.id, L.course, { days: -3 });
  await clearJobs(L.id);
  await db.query(`delete from public.exams where id=$1`, [manualOnly]);
  await db.query(`delete from public.exams where id=$1`, [past]);
  assert.equal((await planJobs(L.id)).length, 0);
  await db.query(`delete from public.exams where id=$1`, [planned]);
  const jobs = await planJobs(L.id);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].input, { exam_id: planned, reason: 'exam_deleted' });
});

test('deleting the account (cascade through exams) queues nothing and does not fail', async () => {
  const L = await learner('gone@x.test');
  await addExam(L.id, L.course);
  await db.query(`delete from auth.users where id=$1`, [L.id]);
  assert.equal((await sup(`select count(*)::int n from public.jobs where user_id=$1`, [L.id]))[0].n, 0);
  assert.equal((await sup(`select count(*)::int n from public.exams where user_id=$1`, [L.id]))[0].n, 0);
});

test('deleting a course (cascades its exams) queues a re-plan for the learner', async () => {
  const L = await learner('coursedel@x.test');
  await addExam(L.id, L.course);
  await clearJobs(L.id);
  await db.query(`delete from public.courses where id=$1`, [L.course]);
  assert.equal((await planJobs(L.id)).length, 1);
});

test('settings change queues a re-plan only with a planner exam', async () => {
  const L = await learner('settings@x.test');
  await db.query(`update public.profiles set daily_goal_minutes = 60 where id=$1`, [L.id]);
  assert.equal((await planJobs(L.id)).length, 0, 'no exam, no job');
  await addExam(L.id, L.course);
  await clearJobs(L.id);
  await db.query(`update public.profiles set full_name = 'Ada' where id=$1`, [L.id]);
  assert.equal((await planJobs(L.id)).length, 0, 'unrelated column');
  await db.query(`update public.profiles set daily_goal_minutes = 90 where id=$1`, [L.id]);
  let jobs = await planJobs(L.id);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].input.reason, 'settings_changed');
  await db.query(`update public.profiles set timezone = 'Asia/Manila' where id=$1`, [L.id]);
  jobs = await planJobs(L.id);
  assert.equal(jobs.length, 1, 'deduped while the first is queued');
  await db.query(`update public.profiles set daily_goal_minutes = 90 where id=$1`, [L.id]);
  assert.equal((await planJobs(L.id)).length, 1, 'unchanged value does not fire');
});

test('archiving a course queues a re-plan only when it has an upcoming planner exam', async () => {
  const L = await learner('archive@x.test');
  await db.query(`update public.courses set is_archived = true where id=$1`, [L.course]);
  assert.equal((await planJobs(L.id)).length, 0);
  await db.query(`update public.courses set is_archived = false where id=$1`, [L.course]);
  await addExam(L.id, L.course);
  await clearJobs(L.id);
  await db.query(`update public.courses set name = 'Bio 2' where id=$1`, [L.course]);
  assert.equal((await planJobs(L.id)).length, 0, 'rename does not re-plan');
  await db.query(`update public.courses set is_archived = true where id=$1`, [L.course]);
  const jobs = await planJobs(L.id);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].input.reason, 'course_changed');
});

test('too_many_jobs never blocks an exam delete, a settings save or an archive', async () => {
  const L = await learner('busy@x.test');
  const exam = await addExam(L.id, L.course);
  await clearJobs(L.id);
  for (let i = 0; i < 20; i++) {
    await db.query(`insert into public.jobs (user_id, kind, input, status) values ($1,'process_material','{}','running')`, [L.id]);
  }
  await db.query(`update public.profiles set daily_goal_minutes = 45 where id=$1`, [L.id]);
  await db.query(`update public.courses set is_archived = true where id=$1`, [L.course]);
  await db.query(`delete from public.exams where id=$1`, [exam]);
  assert.equal((await planJobs(L.id)).length, 0);
  // the explicit button does surface it
  await assert.rejects(asU(L.id, `select public.request_replan()`), /too_many_jobs/);
});

test('too_many_jobs never blocks an exam insert or reschedule; exam inserts share one queued re-plan', async () => {
  const L = await learner('busyexam@x.test');
  await clearJobs(L.id);
  for (let i = 0; i < 20; i++) {
    await db.query(`insert into public.jobs (user_id, kind, input, status) values ($1,'process_material','{}','running')`, [L.id]);
  }
  const exam = await addExam(L.id, L.course);                       // does not throw
  await db.query(`update public.exams set starts_at = starts_at + interval '1 day' where id=$1`, [exam]);
  assert.equal((await planJobs(L.id)).length, 0);
  const M = await learner('manyexams@x.test');
  await clearJobs(M.id);
  for (let i = 0; i < 5; i++) await addExam(M.id, M.course);
  assert.equal((await planJobs(M.id)).length, 1);
});

test('enqueue_daily_replans: a learner at the job limit does not abort the cohort', async () => {
  const utcHour = (await sup(`select extract(hour from now() at time zone 'UTC')::int h`))[0].h;
  const n = (3 - utcHour + 24) % 24;
  const tz = n <= 14 ? `Etc/GMT-${n}` : `Etc/GMT+${24 - n}`;
  const busy = await learner('busy3@x.test');
  const normal = await learner('normal3@x.test');
  await db.query(`update public.profiles set timezone = 'Etc/GMT-14' where id not in ($1,$2) and extract(hour from now() at time zone timezone) = 3`, [busy.id, normal.id]);
  for (const l of [busy, normal]) { await db.query(`update public.profiles set timezone=$2 where id=$1`, [l.id, tz]); await addExam(l.id, l.course); }
  await db.query(`delete from public.jobs`);
  for (let i = 0; i < 20; i++) {
    await db.query(`insert into public.jobs (user_id, kind, input, status) values ($1,'process_material','{}','running')`, [busy.id]);
  }
  const [{ n: queued }] = await sup(`select private.enqueue_daily_replans() n`);
  assert.equal(queued, 1);
  assert.equal((await planJobs(normal.id)).length, 1);
});

test('register_push_token keeps only the 8 most recent devices per learner', async () => {
  const L = await learner('tokens@x.test');
  for (let i = 0; i < 10; i++) {
    await asU(L.id, `select public.register_push_token($1,'ios','d')`, [`ExponentPushToken[cap-${i}-${L.id}]`]);
    await db.query(`update public.push_tokens set last_seen_at = now() - ($2 || ' minutes')::interval where token=$1`, [`ExponentPushToken[cap-${i}-${L.id}]`, String(100 - i)]);
  }
  await asU(L.id, `select public.register_push_token($1,'ios','d')`, [`ExponentPushToken[cap-new-${L.id}]`]);
  const rows = await sup(`select token from public.push_tokens where user_id=$1`, [L.id]);
  assert.equal(rows.length, 8);
  assert.ok(rows.some((r) => r.token.includes('cap-new')));
});

test('request_replan: queues a manual job, 1 per minute, returns the queued id', async () => {
  const L = await learner('button@x.test');
  const [{ id }] = (await asU(L.id, `select public.request_replan() id`)).rows;
  assert.ok(id);
  const jobs = await planJobs(L.id);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].id, id);
  assert.equal(jobs[0].input.reason, 'manual');
  await assert.rejects(asU(L.id, `select public.request_replan()`), /too_many_requests/);
  // a minute later it works again (and dedupes onto the still-queued job)
  await db.query(`update public.jobs set created_at = now() - interval '2 minutes' where id=$1`, [id]);
  const [{ id: again }] = (await asU(L.id, `select public.request_replan() id`)).rows;
  assert.equal(again, id);
  // other learners are not rate limited by this one
  const M = await learner('button2@x.test');
  await asU(M.id, `select public.request_replan()`);
});

test('request_replan and planner RPCs are not executable by the wrong roles', async () => {
  const L = await learner('perm@x.test');
  await assert.rejects(db.transaction(async (tx) => {
    await tx.query(`set local role anon`);
    await tx.query(`select public.request_replan()`);
  }), /permission denied/);
  await assert.rejects(
    asU(L.id, `select public.planner_replace_sessions($1, current_date, '[]'::jsonb, '{}'::jsonb)`, [L.id]), /permission denied/);
  await assert.rejects(asU(L.id, `select private.enqueue_daily_replans()`), /permission denied/);
  await asService(db, (tx) => tx.query(`select public.planner_replace_sessions($1, current_date, '[]'::jsonb, '{"daily_goal_minutes":30}'::jsonb)`, [L.id]));
});

test('enqueue_daily_replans: learners at local hour 03 with a planner exam and no recent plan job', async () => {
  const utcHour = (await sup(`select extract(hour from now() at time zone 'UTC')::int h`))[0].h;
  const zoneFor = (hour) => {
    const n = (hour - utcHour + 24) % 24; // UTC+n puts local time at hour:xx
    return n <= 14 ? `Etc/GMT-${n}` : `Etc/GMT+${24 - n}`;
  };
  const tz = zoneFor(3);
  const night = await learner('night@x.test');
  const day = await learner('day@x.test');
  const noExam = await learner('noexam@x.test');
  const recent = await learner('recent@x.test');
  for (const l of [night, day, noExam, recent]) await db.query(`update public.profiles set timezone = $2 where id=$1`, [l.id, l.id === day.id ? zoneFor(15) : tz]);
  for (const l of [night, day, recent]) await addExam(l.id, l.course);
  // learners from the other tests must not sit at local hour 03
  await db.query(`update public.profiles set timezone = $2 where id not in ($1, $3, $4, $5)`, [night.id, zoneFor(15), day.id, noExam.id, recent.id]);
  await db.query(`delete from public.jobs`);
  await db.query(`insert into public.jobs (user_id, kind, input, status) values ($1,'generate_plan','{}','succeeded')`, [recent.id]);
  const [{ n: queued }] = await sup(`select private.enqueue_daily_replans() n`);
  assert.equal(queued, 1);
  const jobs = await sup(`select user_id, input from public.jobs where kind='generate_plan' and status='queued'`);
  assert.deepEqual(jobs.map((j) => j.user_id), [night.id]);
  assert.equal(jobs[0].input.reason, 'daily');
  // idempotent within 20 hours
  const [{ n: again }] = await sup(`select private.enqueue_daily_replans() n`);
  assert.equal(again, 0);
});

test('planner_replace_sessions swaps future generated sessions and keeps manual, done and past ones', async () => {
  const L = await learner('plan@x.test');
  const exam = await addExam(L.id, L.course);
  const day = (d) => sup(`select (current_date + $1::int)::text d`, [d]).then((r) => r[0].d);
  const ins = async (d, over = {}) => {
    const o = { is_generated: true, done: false, title: 't', ...over };
    return (await sup(
      `insert into public.study_sessions (user_id,course_id,day,kind,title,duration_minutes,is_generated,done) values ($1,$2,current_date + $3::int,'notes',$4,30,$5,$6) returning id`,
      [L.id, L.course, d, o.title, o.is_generated, o.done]))[0].id;
  };
  const past = await ins(-1, { title: 'past generated' });
  const old = await ins(1, { title: 'old generated' });
  const manual = await ins(1, { title: 'manual', is_generated: false });
  const done = await ins(2, { title: 'done generated', done: true });

  const sessions = [
    { course_id: L.course, exam_id: exam, day: await day(1), start_time: '18:00', kind: 'notes', title: 'Review notes · Biology', duration_minutes: 25 },
    { course_id: L.course, exam_id: exam, day: await day(2), start_time: '18:35', kind: 'quiz', title: 'x'.repeat(200), duration_minutes: 30 },
  ];
  const plan = { horizon_end: await day(10), exam_count: 1, daily_goal_minutes: 30, insights: { rest_days: [] }, algorithm_version: 1 };
  const call = () => asService(db, (tx) => tx.query(
    `select public.planner_replace_sessions($1, current_date, $2::jsonb, $3::jsonb) n`, [L.id, JSON.stringify(sessions), JSON.stringify(plan)]));
  assert.equal((await call()).rows[0].n, 2);

  const rows = await sup(`select id, title, is_generated, done, start_time::text st from public.study_sessions where user_id=$1`, [L.id]);
  const ids = rows.map((r) => r.id);
  assert.ok(ids.includes(past) && ids.includes(manual) && ids.includes(done));
  assert.ok(!ids.includes(old));
  assert.equal(rows.length, 5);
  assert.equal(rows.find((r) => r.title.startsWith('xxx')).title.length, 120);
  assert.ok(rows.filter((r) => r.is_generated && !r.done && r.id !== past).length >= 2);

  // idempotent: running again replaces the two new rows, never duplicates
  await call();
  assert.equal((await sup(`select count(*)::int n from public.study_sessions where user_id=$1`, [L.id]))[0].n, 5);

  const [p] = await sup(`select * from public.study_plans where user_id=$1`, [L.id]);
  assert.equal(p.session_count, 2);
  assert.equal(p.exam_count, 1);
  assert.equal(p.daily_goal_minutes, 30);
  assert.equal(p.algorithm_version, 1);
  assert.deepEqual(p.insights, { rest_days: [] });

  // empty plan removes the generated ones and still upserts the header
  sessions.length = 0;
  plan.exam_count = 0;
  plan.horizon_end = null;
  assert.equal((await call()).rows[0].n, 0);
  const left = await sup(`select title from public.study_sessions where user_id=$1 order by title`, [L.id]);
  assert.deepEqual(left.map((r) => r.title), ['done generated', 'manual', 'past generated']);
  assert.equal((await sup(`select count(*)::int n from public.study_plans where user_id=$1`, [L.id]))[0].n, 1);
  assert.equal((await sup(`select horizon_end from public.study_plans where user_id=$1`, [L.id]))[0].horizon_end, null);

  // validation
  await assert.rejects(asService(db, (tx) => tx.query(`select public.planner_replace_sessions($1, current_date, '{}'::jsonb, '{}'::jsonb)`, [L.id])), /invalid_plan/);
  await assert.rejects(asService(db, (tx) => tx.query(
    `select public.planner_replace_sessions($1, current_date, $2::jsonb, $3::jsonb)`,
    [L.id, JSON.stringify(Array.from({ length: 501 }, () => ({}))), '{"daily_goal_minutes":30}'])), /invalid_plan/);
});

test('study_plans: learner reads own row only and cannot write', async () => {
  const A = await learner('plana@x.test');
  const B = await learner('planb@x.test');
  for (const l of [A, B]) {
    await asService(db, (tx) => tx.query(`select public.planner_replace_sessions($1, current_date, '[]'::jsonb, '{"daily_goal_minutes":30}'::jsonb)`, [l.id]));
  }
  assert.deepEqual((await asU(A.id, `select user_id from public.study_plans`)).rows.map((r) => r.user_id), [A.id]);
  await assert.rejects(asU(A.id, `update public.study_plans set exam_count = 9`), /permission denied/);
  await assert.rejects(asU(A.id, `delete from public.study_plans`), /permission denied/);
  await assert.rejects(asU(A.id, `insert into public.study_plans (user_id, from_day, daily_goal_minutes) values ($1, current_date, 30)`, [A.id]), /permission denied/);
});

test('a learner edit turns a generated session manual; marking it done does not', async () => {
  const L = await learner('edit@x.test');
  const mk = async () => (await sup(
    `insert into public.study_sessions (user_id,course_id,day,kind,title,duration_minutes,is_generated) values ($1,$2,current_date + 1,'quiz','Quiz · A',30,true) returning id`,
    [L.id, L.course]))[0].id;
  const gen = (id) => sup(`select is_generated g from public.study_sessions where id=$1`, [id]).then((r) => r[0].g);

  const a = await mk();
  await asU(L.id, `update public.study_sessions set done = true, done_at = now() where id=$1`, [a]);
  assert.equal(await gen(a), true, 'done keeps it generated');

  for (const set of [`start_time = '09:00'`, `duration_minutes = 45`, `title = 'My title'`, `day = current_date + 2`]) {
    const id = await mk();
    await asU(L.id, `update public.study_sessions set ${set} where id=$1`, [id]);
    assert.equal(await gen(id), false, set);
  }
  const same = await mk();
  await asU(L.id, `update public.study_sessions set title = title where id=$1`, [same]);
  assert.equal(await gen(same), true, 'no-op update keeps it generated');
  // the server (superuser / service role) can still rewrite generated sessions
  await db.query(`update public.study_sessions set title = 'server rewrite' where id=$1`, [same]);
  assert.equal(await gen(same), true);
});

test('record_card_review v2 bounds', async () => {
  const L = await learner('fsrs@x.test');
  const set = uuid();
  await db.query(`insert into public.study_sets (id,user_id,course_id,kind,status,title) values ($1,$2,$3,'flashcards','ready','Deck')`, [set, L.id, L.course]);
  const newCard = async (over = '') => {
    const id = uuid();
    await db.query(`insert into public.flashcards (id,user_id,study_set_id,position,front,back) values ($1,$2,$3,(select count(*) from public.flashcards where study_set_id=$3),'f','b')`, [id, L.id, set]);
    if (over) await db.query(`update public.flashcards set ${over} where id=$1`, [id]);
    return id;
  };
  const iso = (ms) => new Date(Date.now() + ms).toISOString();
  const next = (reps, extra = {}) => ({
    due: iso(10 * 60e3), stability: 2.3, difficulty: 5, elapsed_days: 0, scheduled_days: 0, learning_steps: 1,
    reps, lapses: 0, state: 1, last_review: iso(0), ...extra });
  const log = (rating = 3) => ({ rating, state: 0, due: iso(0), stability: 0, difficulty: 0, elapsed_days: 0, last_elapsed_days: 0, scheduled_days: 0, learning_steps: 0, review: iso(0) });
  const call = (card, n, l = log(), ms = null) =>
    asU(L.id, `select * from public.record_card_review($1,$2::jsonb,$3::jsonb,$4)`, [card, JSON.stringify(n), JSON.stringify(l), ms]);
  const bad = (card, n, l, msg) => assert.rejects(call(card, n, l), /invalid_review/, msg);

  const c = await newCard();
  await bad(c, next(1, { difficulty: 11 }), log(), 'difficulty above 10');
  await bad(c, next(1, { difficulty: 0.5 }), log(), 'difficulty below 1');
  await bad(c, next(1, { stability: 0 }), log(), 'stability below 0.001');
  await bad(c, next(1, { stability: 40000 }), log(), 'stability above 36500');
  await bad(c, next(1, { scheduled_days: 366 }), log(), 'interval above maximumInterval');
  await bad(c, next(1, { scheduled_days: -1 }), log(), 'negative interval');
  await bad(c, next(1, { lapses: 1 }), log(3), 'lapse without Again');
  await bad(c, next(1, { lapses: 2 }), log(1), 'two lapses at once');
  await bad(c, next(1, { due: iso(400 * 86400e3) }), log(), 'due too far');
  await bad(c, next(1, { due: iso(-3600e3) }), log(), 'due before the review');
  await bad(c, next(1, { last_review: iso(-2 * 86400e3), due: iso(-2 * 86400e3 + 600e3) }), log(), 'review older than a day');
  await bad(c, next(1, { last_review: iso(3600e3), due: iso(3700e3) }), log(), 'review in the future');
  await bad(c, next(2), log(), 'reps jump');
  await bad(c, next(1), { ...log(), rating: 5 }, 'bad rating');

  const [ok] = (await call(c, next(1), log(3), 1200)).rows;
  assert.equal(ok.reps, 1);
  assert.equal(ok.state, 1);
  assert.equal(ok.lapses, 0);
  assert.equal(ok.stability, 2.3);
  assert.equal((await sup(`select count(*)::int n from public.card_reviews where card_id=$1`, [c]))[0].n, 1);
  // replaying the same review is stale (reps already 1)
  await bad(c, next(1), log(3), 'stale replay');

  // Again on a review card: exactly one lapse
  const r = await newCard(`state = 2, reps = 4, lapses = 1, stability = 10, difficulty = 5, scheduled_days = 10, last_review = now() - interval '10 days'`);
  const [lapsed] = (await call(r, next(5, { lapses: 2, state: 3, stability: 1.5, difficulty: 7 }), log(1))).rows;
  assert.equal(lapsed.lapses, 2);
  assert.equal(lapsed.state, 3);
  // up to a year out is fine
  const y = await newCard(`state = 2, reps = 4, stability = 300, difficulty = 3, scheduled_days = 300`);
  const [year] = (await call(y, next(5, { state: 2, scheduled_days: 365, stability: 400, due: iso(365 * 86400e3) }), log(4))).rows;
  assert.equal(year.scheduled_days, 365);
  // a review stamped within the last day (offline) is accepted
  const o = await newCard();
  await call(o, next(1, { last_review: iso(-20 * 3600e3), due: iso(-20 * 3600e3 + 600e3) }), log(3));
});
