// Phase 3 engagement (20261203000300_engagement.sql): push outbox, producers, claim RPC, streaks, badges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { createDb, createUser, asUser, asService } from './harness.mjs';

const db = await createDb({ seed: false });
const q = async (text, params = []) => (await db.query(text, params)).rows;
const one = async (text, params = []) => (await q(text, params))[0];

const NOW = '2026-12-10T12:00:00Z'; // fixed p_now for scheduled producers
let seq = 0;

async function makeUser({ tz = 'UTC', device = true } = {}) {
  const id = await createUser(db, { email: `eng${++seq}@x.test` });
  await db.query(`update public.profiles set timezone=$2 where id=$1`, [id, tz]);
  if (device) {
    await db.query(`insert into public.push_tokens (user_id, token, platform) values ($1,$2,'ios')`, [id, `ExponentPushToken[${uuid()}]`]);
  }
  return id;
}
async function makeCourse(user, { mastery = 0, archived = false } = {}) {
  const id = uuid();
  await db.query(`insert into public.courses (id,user_id,name,mastery,is_archived) values ($1,$2,'Biology',$3,$4)`, [id, user, mastery, archived]);
  return id;
}
async function makeSet(user, course, status = 'queued', title = 'Cells') {
  const id = uuid();
  await db.query(`insert into public.study_sets (id,user_id,course_id,kind,status,title) values ($1,$2,$3,'flashcards',$4,$5)`, [id, user, course, status, title]);
  return id;
}
async function makeJob(user, course, set, batch) {
  await db.query(
    `insert into public.jobs (user_id,kind,input,course_id,study_set_id,batch_id) values ($1,'generate_study_set','{}',$2,$3,$4)`,
    [user, course, set, batch],
  );
}
const setStatus = (id, s) => db.query(`update public.study_sets set status=$2 where id=$1`, [id, s]);
const notes = (user, kind) =>
  kind
    ? q(`select * from public.notification_log where user_id=$1 and kind=$2 order by id`, [user, kind])
    : q(`select * from public.notification_log where user_id=$1 order by id`, [user]);
const enqueue = async (now = NOW) => (await one(`select private.enqueue_scheduled_notifications($1::timestamptz) n`, [now])).n;
const badges = async (user) => (await q(`select badge from public.user_badges where user_id=$1`, [user])).map((r) => r.badge).sort();
async function activity(user, day, minutes, cards = 0) {
  await db.query(
    `insert into public.study_activity (user_id, day, minutes_studied, cards_reviewed) values ($1,$2,$3,$4)
     on conflict (user_id, day) do update set minutes_studied=excluded.minutes_studied, cards_reviewed=excluded.cards_reviewed`,
    [user, day, minutes, cards],
  );
}
const secret = async () => {
  await db.query(`delete from vault.decrypted_secrets`);
  await db.query(`insert into vault.decrypted_secrets (name, decrypted_secret) values ('trigger_secret_key','k')`);
  await db.query(`delete from net._test_requests`);
};
const claim = async (n) => (await asService(db, (tx) => tx.query(`select * from public.claim_notifications(${n})`))).rows;

test('a settled batch queues exactly one push; none while a set is generating or when all failed', async () => {
  await secret();
  const u = await makeUser();
  const c = await makeCourse(u);
  const batch = uuid();
  const a = await makeSet(u, c, 'generating', 'Kit A');
  const b = await makeSet(u, c, 'generating', 'Kit B');
  const d = await makeSet(u, c, 'generating', 'Kit C');
  for (const s of [a, b, d]) await makeJob(u, c, s, batch);
  await setStatus(a, 'ready');
  await setStatus(b, 'failed');
  assert.equal((await notes(u)).length, 0, 'one set is still generating');
  await setStatus(d, 'ready');
  const rows = await notes(u);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'study_set_ready');
  assert.equal(rows[0].dedupe_key, `batch:${batch}`);
  assert.equal(rows[0].data.ready_count, 2);
  assert.equal(rows[0].data.failed_count, 1);
  assert.deepEqual(rows[0].data.study_set_ids.slice().sort(), [a, d].sort());
  assert.equal(rows[0].data.title, 'Kit A');
  const pokes = await q(`select * from net._test_requests where url like '%notifications-drain%'`);
  assert.equal(pokes.length, 1);
  assert.match(pokes[0].url, /\/api\/v1\/tasks\/notifications-drain\/trigger$/);

  const u2 = await makeUser();
  const c2 = await makeCourse(u2);
  const x = await makeSet(u2, c2, 'generating');
  await makeJob(u2, c2, x, uuid());
  await setStatus(x, 'failed');
  assert.equal((await notes(u2)).length, 0);
});

test('a single set without a batch notifies once when ready; failed does not', async () => {
  const u = await makeUser();
  const c = await makeCourse(u);
  const s = await makeSet(u, c, 'generating');
  await setStatus(s, 'failed');
  assert.equal((await notes(u)).length, 0);
  const s2 = await makeSet(u, c, 'generating', 'Quiz');
  await setStatus(s2, 'ready');
  const rows = await notes(u);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].dedupe_key, `set:${s2}`);
  assert.equal(rows[0].data.batch_id, null);
});

test('preference off queues nothing; no device queues an inbox-only row; poke is skipped without a vault secret', async () => {
  const off = await makeUser();
  await db.query(`update public.profiles set notify_study_set_ready=false where id=$1`, [off]);
  const nodev = await makeUser({ device: false });
  for (const u of [off, nodev]) {
    const c = await makeCourse(u);
    const s = await makeSet(u, c, 'generating');
    await setStatus(s, 'ready');
  }
  assert.equal((await notes(off)).length, 0);
  // 20261204000400_notification_inbox: stored for the in-app inbox, never sent
  assert.deepEqual((await notes(nodev)).map((r) => [r.status, r.error]), [['skipped', 'no_device']]);
  await db.query(`delete from vault.decrypted_secrets`);
  await db.query(`delete from net._test_requests`);
  const u = await makeUser();
  const c = await makeCourse(u);
  await setStatus(await makeSet(u, c, 'generating'), 'ready');
  assert.equal((await notes(u)).length, 1);
  assert.equal((await q(`select * from net._test_requests`)).length, 0);
});

test('daily reminder: window, goal met, timezone, dedupe, planned sessions', async () => {
  const u = await makeUser();
  await db.query(`update public.profiles set daily_reminder_time='12:00' where id=$1`, [u]);
  await enqueue('2026-12-10T11:59:00Z');
  assert.equal((await notes(u, 'daily_reminder')).length, 0, 'before the window');
  await enqueue('2026-12-10T13:00:00Z');
  assert.equal((await notes(u, 'daily_reminder')).length, 0, 'after the window');
  await enqueue('2026-12-10T12:30:00Z');
  const rows = await notes(u, 'daily_reminder');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].dedupe_key, 'day:2026-12-10');
  assert.equal(rows[0].data.goal_minutes, 30);
  await enqueue('2026-12-10T12:40:00Z');
  assert.equal((await notes(u, 'daily_reminder')).length, 1, 'dedupe on re-run');

  const m = await makeUser();
  await db.query(`update public.profiles set daily_reminder_time='12:00' where id=$1`, [m]);
  await activity(m, '2026-12-10', 30);
  await enqueue('2026-12-10T12:05:00Z');
  assert.equal((await notes(m, 'daily_reminder')).length, 0, 'goal met');

  const t = await makeUser({ tz: 'Asia/Tokyo' }); // 12:10 UTC is 21:10 in Tokyo
  await db.query(`update public.profiles set daily_reminder_time='21:00' where id=$1`, [t]);
  await enqueue('2026-12-10T12:10:00Z');
  const tr = await notes(t, 'daily_reminder');
  assert.equal(tr.length, 1);
  assert.equal(tr[0].dedupe_key, 'day:2026-12-10');

  const p = await makeUser();
  await db.query(`update public.profiles set daily_reminder_time='12:00' where id=$1`, [p]);
  const c = await makeCourse(p);
  await db.query(
    `insert into public.study_sessions (user_id,course_id,day,kind,title,duration_minutes)
     values ($1,$2,'2026-12-10','quiz','Q',25),($1,$2,'2026-12-10','notes','N',15)`,
    [p, c],
  );
  await enqueue('2026-12-10T12:20:00Z');
  const pr = (await notes(p, 'daily_reminder'))[0];
  assert.equal(Number(pr.data.sessions_left), 2);
  assert.equal(Number(pr.data.minutes_planned_left), 40);
});

test('streak at risk: streak >= 2, nothing today, 20:00 window, quiet hours skip', async () => {
  const two = await makeUser();
  await activity(two, '2026-12-09', 10);
  await activity(two, '2026-12-08', 10);
  const one_ = await makeUser();
  await activity(one_, '2026-12-09', 10);
  const today = await makeUser();
  for (const d of ['2026-12-08', '2026-12-09', '2026-12-10']) await activity(today, d, 5);
  const quiet = await makeUser();
  await db.query(`update public.profiles set quiet_hours_start='20:00', quiet_hours_end='07:00' where id=$1`, [quiet]);
  await activity(quiet, '2026-12-09', 10);
  await activity(quiet, '2026-12-08', 10);
  await enqueue('2026-12-10T19:59:00Z');
  assert.equal((await notes(two, 'streak_at_risk')).length, 0, 'before 20:00');
  await enqueue('2026-12-10T20:15:00Z');
  const rows = await notes(two, 'streak_at_risk');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].data.streak, 2);
  assert.equal((await notes(one_, 'streak_at_risk')).length, 0);
  assert.equal((await notes(today, 'streak_at_risk')).length, 0);
  assert.equal((await notes(quiet, 'streak_at_risk')).length, 0);
});

test('exam countdown: 7/3/1 days at 09:00 local only; not for archived courses', async () => {
  const u = await makeUser();
  const c = await makeCourse(u, { mastery: 71.4 });
  const arch = await makeCourse(u, { archived: true });
  const exam = async (course, startsAt) => {
    const id = uuid();
    await db.query(`insert into public.exams (id,user_id,course_id,name,starts_at) values ($1,$2,$3,'Final',$4)`, [id, u, course, startsAt]);
    return id;
  };
  const e7 = await exam(c, '2026-12-17T15:00:00Z');
  const e5 = await exam(c, '2026-12-15T15:00:00Z');
  await exam(arch, '2026-12-13T15:00:00Z');
  await enqueue('2026-12-10T08:30:00Z');
  assert.equal((await notes(u, 'exam_countdown')).length, 0, 'before 09:00');
  await enqueue('2026-12-10T09:10:00Z');
  const rows = await notes(u, 'exam_countdown');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].dedupe_key, `exam:${e7}:7`);
  assert.equal(rows[0].data.days_left, 7);
  assert.equal(Number(rows[0].data.readiness), 71);
  assert.ok(!rows.some((r) => r.data.exam_id === e5));
  await enqueue('2026-12-10T09:20:00Z');
  assert.equal((await notes(u, 'exam_countdown')).length, 1, 'dedupe');
  await enqueue('2026-12-14T09:05:00Z'); // e7 is 3 days away
  await enqueue('2026-12-16T09:05:00Z'); // e7 is 1 day away
  const days = (await notes(u, 'exam_countdown')).filter((r) => r.data.exam_id === e7).map((r) => r.dedupe_key.split(':')[2]);
  assert.deepEqual(days, ['7', '3', '1']);
});

test('claim_notifications: expiry, disabled, stuck sending recovery, quiet flag, limit', async () => {
  await db.query(`delete from public.notification_log`);
  const u = await makeUser();
  const ins = async (kind, key, createdAgo = '0 seconds') =>
    (await one(
      `insert into public.notification_log (user_id,kind,dedupe_key,created_at) values ($1,$2,$3, now() - $4::interval) returning id`,
      [u, kind, key, createdAgo],
    )).id;
  const oldStudy = await ins('study_set_ready', 'old', '5 hours');
  const oldDaily = await ins('daily_reminder', 'old', '5 hours');
  const veryOld = await ins('study_set_ready', 'older', '25 hours');
  const stuck = await ins('streak_at_risk', 'stuck');
  await db.query(`update public.notification_log set status='sending', attempts=1, claimed_at=now() - interval '20 minutes' where id=$1`, [stuck]);
  const spent = await ins('exam_countdown', 'spent');
  await db.query(`update public.notification_log set status='sending', attempts=3, claimed_at=now() - interval '20 minutes' where id=$1`, [spent]);
  const fresh = await ins('study_set_ready', 'fresh');

  const claimed = await claim(100);
  assert.deepEqual(claimed.map((r) => Number(r.id)).sort(), [oldStudy, stuck, fresh].map(Number).sort());
  assert.ok(claimed.every((r) => r.status === 'sending' && r.claimed_at));
  assert.equal(claimed.find((r) => Number(r.id) === Number(stuck)).attempts, 2);
  const st = Object.fromEntries((await q(`select id,status,error from public.notification_log`)).map((r) => [String(r.id), r]));
  assert.deepEqual([st[oldDaily].status, st[oldDaily].error], ['skipped', 'expired']);
  assert.deepEqual([st[veryOld].status, st[veryOld].error], ['skipped', 'expired']);
  assert.equal(st[spent].status, 'failed');

  await db.query(`update public.profiles set notify_study_set_ready=false where id=$1`, [u]);
  const d = await ins('study_set_ready', 'dis');
  assert.equal((await claim(100)).length, 0);
  const dr = await one(`select status, error from public.notification_log where id=$1`, [d]);
  assert.deepEqual([dr.status, dr.error], ['skipped', 'disabled']);

  await db.query(`update public.profiles set notify_study_set_ready=true, quiet_hours_start='00:00', quiet_hours_end='23:59:59' where id=$1`, [u]);
  await ins('study_set_ready', 'q1');
  await ins('study_set_ready', 'q2');
  const lim = await claim(1);
  assert.equal(lim.length, 1);
  assert.equal(lim[0].quiet, true);
});

test('claim_notifications and the outbox are not reachable by learners', async () => {
  const u = await makeUser();
  await assert.rejects(asUser(db, u, (tx) => tx.query(`select * from public.claim_notifications(1)`)), /permission denied/);
  await assert.rejects(asUser(db, u, (tx) => tx.query(`select * from public.notification_log`)), /permission denied/);
});

test('in_quiet_hours: wrap-around, equal = off, timezone', async () => {
  const u = await makeUser({ tz: 'Asia/Tokyo' });
  const at = async (t) => (await one(`select private.in_quiet_hours($1, $2::timestamptz) v`, [u, t])).v;
  assert.equal(await at('2026-12-10T14:00:00Z'), true); // 23:00 JST
  assert.equal(await at('2026-12-10T21:30:00Z'), true); // 06:30 JST
  assert.equal(await at('2026-12-10T22:00:00Z'), false); // 07:00 JST
  assert.equal(await at('2026-12-10T03:00:00Z'), false); // 12:00 JST
  await db.query(`update public.profiles set quiet_hours_start='08:00', quiet_hours_end='08:00' where id=$1`, [u]);
  assert.equal(await at('2026-12-10T14:00:00Z'), false);
  await db.query(`update public.profiles set quiet_hours_start='09:00', quiet_hours_end='12:00' where id=$1`, [u]);
  assert.equal(await at('2026-12-10T01:00:00Z'), true); // 10:00 JST
  assert.equal(await at('2026-12-10T14:00:00Z'), false);
});

test('quiet hours columns are client-editable by the learner', async () => {
  const u = await makeUser();
  await asUser(db, u, (tx) => tx.query(`update public.profiles set quiet_hours_start='21:30', quiet_hours_end='06:00' where id=$1`, [u]));
  assert.equal((await one(`select quiet_hours_start s from public.profiles where id=$1`, [u])).s, '21:30:00');
});

test('streak_ending counts consecutive study days ending on a day', async () => {
  const u = await makeUser();
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05', '2026-12-06']) await activity(u, d, 5);
  await activity(u, '2026-12-04', 0, 0);
  const s = async (d) => (await one(`select private.streak_ending($1,$2::date) n`, [u, d])).n;
  assert.equal(await s('2026-12-03'), 3);
  assert.equal(await s('2026-12-04'), 0);
  assert.equal(await s('2026-12-06'), 2);
  await activity(u, '2026-12-04', 0, 3);
  assert.equal(await s('2026-12-06'), 6);
});

test('badges: streaks, cards, goal getter via touch_activity', async () => {
  const u = await makeUser();
  const day = (n) => `((now() at time zone 'UTC')::date - ${n})`;
  for (const n of [1, 2]) await db.query(`insert into public.study_activity (user_id, day, minutes_studied) values ($1, ${day(n)}, 30)`, [u]);
  await db.query(`select private.touch_activity($1, 30, 0)`, [u]);
  let b = await badges(u);
  assert.ok(b.includes('streak_3'));
  assert.ok(!b.includes('streak_7'));
  assert.ok(!b.includes('goal_getter'), 'only 3 goal days');
  for (const n of [3, 4, 5, 6]) await db.query(`insert into public.study_activity (user_id, day, minutes_studied) values ($1, ${day(n)}, 30)`, [u]);
  await db.query(`select private.touch_activity($1, 1, 0)`, [u]);
  b = await badges(u);
  assert.ok(b.includes('streak_7'));
  assert.ok(b.includes('goal_getter'));
  assert.ok(!b.includes('streak_30'));
  assert.ok(!b.includes('cards_100'));
  await db.query(`update public.study_activity set cards_reviewed=99 where user_id=$1 and day=${day(1)}`, [u]);
  await db.query(`select private.touch_activity($1, 0, 0)`, [u]);
  assert.ok(!(await badges(u)).includes('cards_100'), 'cards only checked when cards were reviewed');
  await db.query(`select private.touch_activity($1, 0, 1)`, [u]);
  assert.ok((await badges(u)).includes('cards_100'));
  await db.query(`update public.study_activity set cards_reviewed=1000 where user_id=$1 and day=${day(2)}`, [u]);
  await db.query(`select private.touch_activity($1, 0, 1)`, [u]);
  assert.ok((await badges(u)).includes('cards_1000'));
  for (let n = 7; n < 31; n++) await db.query(`insert into public.study_activity (user_id, day, minutes_studied) values ($1, ${day(n)}, 1)`, [u]);
  await db.query(`select private.touch_activity($1, 1, 0)`, [u]);
  assert.ok((await badges(u)).includes('streak_30'));
});

test('badges: night owl and early bird follow the learner local hour', async () => {
  const tzFor = (hour) =>
    `select case when x <= 14 then 'Etc/GMT-' || x else 'Etc/GMT+' || (24 - x) end tz
     from (select mod(${hour} - extract(hour from now() at time zone 'UTC')::int + 24, 24) x) s`;
  const run = async (hour) => {
    const u = await makeUser();
    const tz = (await one(tzFor(hour))).tz;
    await db.query(`update public.profiles set timezone=$2 where id=$1`, [u, tz]);
    await db.query(`select private.touch_activity($1, 5, 0)`, [u]);
    return badges(u);
  };
  const night = await run(22);
  assert.ok(night.includes('night_owl'));
  assert.ok(!night.includes('early_bird'));
  assert.ok((await run(3)).includes('night_owl'));
  const early = await run(5);
  assert.ok(early.includes('early_bird'));
  assert.ok(!early.includes('night_owl'));
  const midday = await run(13);
  assert.ok(!midday.includes('night_owl') && !midday.includes('early_bird'));
});

test('badges: first_upload, lecture_recorder, first_study_set, quiz_ace, exam_ready', async () => {
  const u = await makeUser({ device: false });
  const c = await makeCourse(u);
  const mat = async (kind) => {
    const id = uuid();
    await db.query(
      `insert into public.materials (id,user_id,course_id,kind,title,text_content) values ($1,$2,$3,$4,'m',$5)`,
      [id, u, c, kind, kind === 'text' ? 'hello' : null],
    );
    return id;
  };
  const m1 = await mat('text');
  assert.deepEqual(await badges(u), [], 'not ready yet');
  await db.query(`update public.materials set status='ready' where id=$1`, [m1]);
  assert.deepEqual(await badges(u), ['first_upload']);
  const m2 = await mat('recording');
  await db.query(`update public.materials set status='ready' where id=$1`, [m2]);
  assert.deepEqual(await badges(u), ['first_upload', 'lecture_recorder']);

  const s = await makeSet(u, c, 'generating');
  await setStatus(s, 'ready');
  assert.ok((await badges(u)).includes('first_study_set'));

  for (let i = 0; i < 10; i++) {
    const id = uuid();
    await db.query(`insert into public.quiz_attempts (id,user_id,study_set_id) values ($1,$2,$3)`, [id, u, s]);
    await db.query(`update public.quiz_attempts set finished_at=now() where id=$1`, [id]);
    if (i === 8) assert.ok(!(await badges(u)).includes('quiz_ace'));
  }
  assert.ok((await badges(u)).includes('quiz_ace'));

  await db.query(`update public.courses set mastery=89 where id=$1`, [c]);
  assert.ok(!(await badges(u)).includes('exam_ready'));
  await db.query(`update public.courses set mastery=90 where id=$1`, [c]);
  assert.ok((await badges(u)).includes('exam_ready'));
});

test('backfill awards badges existing data already earned', async () => {
  // Re-run the migration's backfill statement against fresh data.
  const u = await makeUser({ device: false });
  const c = await makeCourse(u, { mastery: 95 });
  await db.query(`insert into public.materials (user_id,course_id,kind,title,text_content,status) values ($1,$2,'text','m','x','ready')`, [u, c]);
  await activity(u, '2026-12-01', 5, 150);
  await db.query(`delete from public.user_badges where user_id=$1`, [u]);
  const sqlText = (await import('node:fs')).readFileSync(new URL('../migrations/20261203000300_engagement.sql', import.meta.url), 'utf8');
  const start = sqlText.indexOf('insert into public.user_badges');
  const end = sqlText.indexOf('on conflict do nothing;', start) + 'on conflict do nothing;'.length;
  await db.exec(sqlText.slice(start, end));
  assert.deepEqual(await badges(u), ['cards_100', 'exam_ready', 'first_upload']);
});
