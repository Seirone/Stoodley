import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, createUser, asUser, asAnon, asService } from './harness.mjs';

const MAYA = '11111111-1111-4111-8111-111111111111';

const TABLES = [
  'profiles', 'entitlements', 'billing_events', 'plan_limits', 'usage_counters', 'push_tokens',
  'courses', 'exams', 'topics', 'materials', 'material_bookmarks', 'material_chunks',
  'study_sets', 'study_set_materials', 'flashcards', 'card_reviews',
  'quiz_questions', 'quiz_attempts', 'quiz_answers', 'test_questions', 'test_attempts', 'test_answers',
  'lesson_parts', 'podcasts', 'tutor_threads', 'tutor_messages',
  'study_sessions', 'study_activity', 'user_badges', 'jobs',
];

let db;
test('migrations and seed apply', async () => {
  db = await createDb();
});

test('all 30 tables exist with RLS enabled, plus 2 views', async () => {
  const r = await db.query(
    `select c.relname, c.relkind, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r','v')`,
  );
  const by = Object.fromEntries(r.rows.map((x) => [x.relname, x]));
  assert.equal(TABLES.length, 30);
  for (const t of TABLES) {
    assert.ok(by[t], `missing table ${t}`);
    assert.equal(by[t].relrowsecurity, true, `RLS off on ${t}`);
  }
  assert.equal(by.course_overview?.relkind, 'v');
  assert.equal(by.study_set_overview?.relkind, 'v');
});

test('profile trigger fired for the seeded user', async () => {
  const p = (await db.query(`select * from public.profiles where id = $1`, [MAYA])).rows[0];
  assert.equal(p.full_name, 'Maya Reyes');
  const e = (await db.query(`select * from public.entitlements where user_id = $1`, [MAYA])).rows[0];
  assert.equal(e.plan, 'pro');
});

test('seed content present', async () => {
  const n = async (sql) => (await db.query(sql)).rows[0].c;
  assert.equal(await n(`select count(*)::int c from public.courses`), 4);
  assert.equal(await n(`select count(*)::int c from public.flashcards`), 8);
  assert.equal(await n(`select count(*)::int c from public.quiz_questions`), 5);
  assert.equal(await n(`select count(*)::int c from public.study_sessions`), 4);
  assert.equal(await n(`select item_count::int c from public.study_sets where kind = 'flashcards'`), 8);
});

test('anon is locked out; user sees own rows; RPCs run; server-only columns are protected', async () => {
  await assert.rejects(asAnon(db, (tx) => tx.query('select * from public.courses')), /permission denied/);
  await asUser(db, MAYA, async (tx) => {
    assert.equal((await tx.query('select count(*)::int c from public.courses')).rows[0].c, 4);
    const d = (await tx.query('select public.get_dashboard() d')).rows[0].d;
    assert.equal(d.today_sessions.length, 4);
    const u = (await tx.query('select public.get_usage() u')).rows[0].u;
    assert.equal(u.plan, 'pro');
    const p = (await tx.query('select public.get_progress(7) p')).rows[0].p;
    assert.equal(p.best_streak, 19);
  });
  await assert.rejects(
    asUser(db, MAYA, (tx) => tx.query(`update public.courses set mastery = 100`)),
    /permission denied/,
  );
});

test('free plan: course limit and tutor quota raise quota_exceeded', async () => {
  const d2 = await createDb({ seed: false });
  const u = await createUser(d2, { email: 'free@x.test' });
  await asUser(d2, u, (tx) => tx.query(`insert into public.courses (name) values ('A'), ('B')`));
  await assert.rejects(
    asUser(d2, u, (tx) => tx.query(`insert into public.courses (name) values ('C')`)),
    /quota_exceeded/,
  );
  const course = (await d2.query(`select id from public.courses limit 1`)).rows[0].id;
  for (let i = 0; i < 10; i++) {
    await asUser(d2, u, (tx) => tx.query(`select public.send_tutor_message($1, 'hi')`, [course]));
  }
  await assert.rejects(
    asUser(d2, u, (tx) => tx.query(`select public.send_tutor_message($1, 'hi')`, [course])),
    /quota_exceeded/,
  );
});

test('service role can write server-only tables', async () => {
  await asService(db, (tx) =>
    tx.query(`update public.entitlements set will_renew = true where user_id = $1`, [MAYA]),
  );
});

test('RPC flows: card review, quiz attempt, search, storage policy', async () => {
  await asUser(db, MAYA, async (tx) => {
    const card = (await tx.query(`select id, reps from public.flashcards where state = 0 limit 1`)).rows[0];
    const next = { due: new Date(Date.now() + 864e5).toISOString(), stability: 2, difficulty: 5, elapsed_days: 0,
      scheduled_days: 1, learning_steps: 0, reps: card.reps + 1, lapses: 0, state: 1, last_review: new Date().toISOString() };
    const log = { rating: 3, state: 0, due: next.due, stability: 2, difficulty: 5, elapsed_days: 0,
      last_elapsed_days: 0, scheduled_days: 1, learning_steps: 0 };
    const r = (await tx.query(`select (public.record_card_review($1, $2::jsonb, $3::jsonb, 1500)).reps r`,
      [card.id, JSON.stringify(next), JSON.stringify(log)])).rows[0];
    assert.equal(r.r, 1);

    const set = (await tx.query(`select id from public.study_sets where kind = 'quiz'`)).rows[0].id;
    const att = (await tx.query(`insert into public.quiz_attempts (study_set_id) values ($1) returning id`, [set])).rows[0].id;
    const qs = (await tx.query(`select id, correct_index from public.quiz_questions where study_set_id = $1`, [set])).rows;
    for (const q of qs) {
      await tx.query(`insert into public.quiz_answers (attempt_id, question_id, selected_index) values ($1, $2, $3)`,
        [att, q.id, q.correct_index]);
    }
    const fin = (await tx.query(`select (public.finish_quiz_attempt($1)).score_percent s`, [att])).rows[0];
    assert.equal(Number(fin.s), 100);

    const z = '[' + new Array(1024).fill(0).join(',') + ']';
    const course = (await tx.query(`select id from public.courses limit 1`)).rows[0].id;
    await tx.query(`select * from public.match_chunks($1::vector, $2, 3)`, [z, course]);
  });
  // upload refused without an uploading material
  await assert.rejects(
    asUser(db, MAYA, (tx) => tx.query(
      `insert into storage.objects (bucket_id, name) values ('materials', $1)`, [`${MAYA}/${MAYA}/x.pdf`])),
    /row-level security/,
  );
});
