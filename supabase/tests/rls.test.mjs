// Row Level Security, grants and RPC tests (docs/database.md sections 4-6).
// Two learners (A, B, both Pro so the free-plan limits do not interfere), anon, and service_role.
// Negative tests only assert; the "denial suite" is bracketed by a full-database snapshot so any
// silent write that slips through RLS is caught even when an individual assertion would not notice it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { createDb, createUser, asUser, asAnon, asService } from './harness.mjs';

const db = await createDb({ seed: false });

const SEC = /permission denied|row-level security|violates foreign key|not_authenticated/i;

const TABLES = [
  'profiles', 'entitlements', 'billing_events', 'plan_limits', 'usage_counters', 'push_tokens',
  'courses', 'exams', 'topics', 'materials', 'material_bookmarks', 'material_chunks',
  'study_sets', 'study_set_materials', 'flashcards', 'card_reviews',
  'quiz_questions', 'quiz_attempts', 'quiz_answers', 'test_questions', 'test_attempts', 'test_answers',
  'lesson_parts', 'podcasts', 'tutor_threads', 'tutor_messages',
  'study_sessions', 'study_activity', 'user_badges', 'jobs',
];
const VIEWS = ['course_overview', 'study_set_overview'];
// owner column per table
const OWNER = Object.fromEntries(TABLES.map((t) => [t, t === 'profiles' ? 'id' : 'user_id']));

// ---------------------------------------------------------------- helpers
const as = (id) => (fn) => asUser(db, id, fn);
const sql = (who, text, params = []) => who((tx) => tx.query(text, params));
const rows = async (who, text, params = []) => (await sql(who, text, params)).rows;
const sup = async (text, params = []) => (await db.query(text, params)).rows; // superuser, bypasses RLS
const reject = (who, text, params, re = SEC) => assert.rejects(sql(who, text, params), re);

/** The statement must either be refused (permission / RLS / FK) or touch zero rows. */
async function noEffect(who, text, params = [], re = SEC) {
  let r;
  try {
    r = await sql(who, text, params);
  } catch (e) {
    assert.match(e.message, re, `unexpected error for: ${text}`);
    return;
  }
  assert.equal(r.affectedRows ?? r.rows.length, 0, `statement had an effect: ${text}`);
}

const vec = (i) => JSON.stringify(Array.from({ length: 1024 }, (_, k) => (k === i ? 1 : 0)));
const iso = (ms) => new Date(Date.now() + ms).toISOString();

async function makeUser(tag, plan = 'pro') {
  const id = await createUser(db, { email: `${tag}-${uuid().slice(0, 6)}@x.test` });
  if (plan === 'pro') {
    await db.query(
      `update public.entitlements set plan='pro', billing_period='yearly', store='promotional',
         current_period_end = now() + interval '1 year' where user_id=$1`, [id]);
  }
  return id;
}

/** Superuser-built fixture: one of everything for a learner. */
async function seed(uid, tag) {
  const f = { uid };
  for (const k of ['course', 'exam', 'topic', 'mat', 'matUp', 'bm', 'sFlash', 'sQuiz', 'sQuiz2', 'sTest', 'sLesson',
    'sPod', 'sNotes', 'card', 'qq1', 'qq2', 'qq3', 'qa', 'tq', 'tq2', 'ta', 'tans', 'lp', 'thread', 'msgU', 'msgA',
    'session', 'job']) f[k] = uuid();
  f.token = `ExponentPushToken[${tag}-${uuid()}]`;
  f.path = `${uid}/${f.mat}/lecture.pdf`;
  const q = (s, p) => db.query(s, p);
  await q(`insert into public.courses (id,user_id,name,code,color) values ($1,$2,$3,'BIO 101','green')`, [f.course, uid, `${tag} course`]);
  await q(`insert into public.exams (id,user_id,course_id,name,starts_at,add_to_planner) values ($1,$2,$3,'Final',now()+interval '30 days',false)`, [f.exam, uid, f.course]);
  await q(`insert into public.topics (id,user_id,course_id,name) values ($1,$2,$3,'Glycolysis')`, [f.topic, uid, f.course]);
  await q(`insert into public.materials (id,user_id,course_id,kind,status,title,storage_path) values ($1,$2,$3,'pdf','ready',$4,$5)`, [f.mat, uid, f.course, `${tag} lecture`, f.path]);
  await q(`insert into public.materials (id,user_id,course_id,kind,status,title) values ($1,$2,$3,'pdf','uploading',$4)`, [f.matUp, uid, f.course, `${tag} pending`]);
  await q(`insert into public.material_bookmarks (id,user_id,material_id,at_seconds) values ($1,$2,$3,12.5)`, [f.bm, uid, f.mat]);
  await q(`insert into public.material_chunks (user_id,course_id,material_id,chunk_index,content,page,embedding)
           values ($1,$2,$3,0,$4,1,$5::extensions.vector)`, [uid, f.course, f.mat, `${tag} chunk secret`, vec(tag === 'A' ? 0 : 1)]);
  for (const [k, kind] of [['sFlash', 'flashcards'], ['sQuiz', 'quiz'], ['sQuiz2', 'quiz'], ['sTest', 'written_test'],
    ['sLesson', 'lesson'], ['sPod', 'podcast'], ['sNotes', 'notes']]) {
    await q(`insert into public.study_sets (id,user_id,course_id,kind,status,title) values ($1,$2,$3,$4,'ready',$5)`, [f[k], uid, f.course, kind, `${tag} ${kind}`]);
  }
  await q(`insert into public.study_set_materials (study_set_id,material_id,user_id) values ($1,$2,$3)`, [f.sFlash, f.mat, uid]);
  await q(`insert into public.flashcards (id,user_id,study_set_id,topic_id,front,back) values ($1,$2,$3,$4,'front','back')`, [f.card, uid, f.sFlash, f.topic]);
  await q(`insert into public.card_reviews (user_id,card_id,study_set_id,rating) values ($1,$2,$3,3)`, [uid, f.card, f.sFlash]);
  const choices = JSON.stringify(['a', 'b', 'c']);
  await q(`insert into public.quiz_questions (id,user_id,study_set_id,position,prompt,choices,correct_index,explanation) values ($1,$2,$3,1,'q1',$4,0,'e')`, [f.qq1, uid, f.sQuiz, choices]);
  await q(`insert into public.quiz_questions (id,user_id,study_set_id,position,prompt,choices,correct_index,explanation) values ($1,$2,$3,2,'q2',$4,1,'e')`, [f.qq2, uid, f.sQuiz, choices]);
  await q(`insert into public.quiz_questions (id,user_id,study_set_id,position,prompt,choices,correct_index,explanation) values ($1,$2,$3,1,'other set',$4,0,'e')`, [f.qq3, uid, f.sQuiz2, choices]);
  await q(`insert into public.quiz_attempts (id,user_id,study_set_id) values ($1,$2,$3)`, [f.qa, uid, f.sQuiz]);
  await q(`insert into public.quiz_answers (user_id,attempt_id,question_id,selected_index) values ($1,$2,$3,0)`, [uid, f.qa, f.qq1]);
  await q(`insert into public.test_questions (id,user_id,study_set_id,position,prompt,model_answer) values ($1,$2,$3,1,'explain','model')`, [f.tq, uid, f.sTest]);
  await q(`insert into public.test_questions (id,user_id,study_set_id,position,prompt,model_answer) values ($1,$2,$3,2,'explain 2','model')`, [f.tq2, uid, f.sTest]);
  await q(`insert into public.test_attempts (id,user_id,study_set_id) values ($1,$2,$3)`, [f.ta, uid, f.sTest]);
  await q(`insert into public.test_answers (id,user_id,attempt_id,question_id,answer_text) values ($1,$2,$3,$4,'my draft')`, [f.tans, uid, f.ta, f.tq]);
  await q(`insert into public.lesson_parts (id,user_id,study_set_id,position,title,content) values ($1,$2,$3,1,'Part 1','{"blocks":[]}')`, [f.lp, uid, f.sLesson]);
  await q(`insert into public.podcasts (study_set_id,user_id,host1_voice,host2_voice,length_minutes) values ($1,$2,'sam','jo',10)`, [f.sPod, uid]);
  await q(`insert into public.tutor_threads (id,user_id,course_id,title) values ($1,$2,$3,'thread')`, [f.thread, uid, f.course]);
  await q(`insert into public.tutor_messages (id,user_id,thread_id,role,content) values ($1,$2,$3,'user','hello')`, [f.msgU, uid, f.thread]);
  await q(`insert into public.tutor_messages (id,user_id,thread_id,role,content) values ($1,$2,$3,'assistant','hi there')`, [f.msgA, uid, f.thread]);
  await q(`insert into public.study_sessions (id,user_id,course_id,study_set_id,exam_id,day,kind,title,duration_minutes)
           values ($1,$2,$3,$4,$5,current_date,'flashcards','Cards',20)`, [f.session, uid, f.course, f.sFlash, f.exam]);
  await q(`insert into public.study_activity (user_id,day,minutes_studied,cards_reviewed) values ($1,current_date - 3,25,5)`, [uid]);
  await q(`insert into public.user_badges (user_id,badge) values ($1,'perfect_quiz')`, [uid]);
  await q(`insert into public.jobs (id,user_id,kind,course_id) values ($1,$2,'process_material',$3)`, [f.job, uid, f.course]);
  await q(`insert into public.push_tokens (user_id,token,platform) values ($1,$2,'ios')`, [uid, f.token]);
  await q(`insert into public.usage_counters (user_id,metric,period_start,used) values ($1,'uploads',date '2026-01-01',1)`, [uid]);
  return f;
}

const A = await makeUser('a');
const B = await makeUser('b');
const FA = await seed(A, 'A');
const FB = await seed(B, 'B');
const asA = as(A);
const asB = as(B);
const anon = (fn) => asAnon(db, fn);
const service = (fn) => asService(db, fn);

async function snapshot() {
  const out = {};
  for (const t of TABLES) {
    const r = await sup(`select count(*)::int c, coalesce(md5(string_agg(x::text, '|' order by x::text)), '') h from public.${t} x`);
    out[t] = `${r[0].c}:${r[0].h}`;
  }
  return out;
}
const sameSnapshot = (before, after) => {
  for (const t of TABLES) assert.equal(after[t], before[t], `table ${t} was modified by a client that should not be able to`);
};

// ================================================================ fixture sanity
test('fixture: A and B are Pro learners with identical shapes', async () => {
  assert.equal((await sup(`select count(*)::int c from public.profiles where id in ($1,$2)`, [A, B]))[0].c, 2);
  for (const t of TABLES) {
    if (['billing_events', 'plan_limits'].includes(t)) continue;
    const n = (await sup(`select count(*)::int c from public.${t} where ${OWNER[t]} = $1`, [A]))[0].c;
    assert.ok(n >= 1, `fixture is missing a row in ${t}`);
  }
});

// ================================================================ read isolation (every table)
test('A reads only A rows on every user-owned table; B rows are invisible', async () => {
  for (const t of TABLES) {
    if (t === 'billing_events' || t === 'plan_limits') continue;
    const col = OWNER[t];
    const mine = await rows(asA, `select distinct ${col}::text as o from public.${t}`);
    assert.deepEqual(mine.map((r) => r.o), [A], `${t}: A sees rows not owned by A`);
    const theirs = await rows(asA, `select * from public.${t} where ${col} = $1`, [B]);
    assert.equal(theirs.length, 0, `${t}: A can read B's rows`);
    const mineB = await rows(asB, `select distinct ${col}::text as o from public.${t}`);
    assert.deepEqual(mineB.map((r) => r.o), [B], `${t}: B sees rows not owned by B`);
    assert.equal((await rows(asB, `select * from public.${t} where ${col} = $1`, [A])).length, 0, `${t}: B can read A's rows`);
  }
});

test('A cannot fetch B rows by primary key', async () => {
  const checks = [
    ['courses', 'id', FB.course], ['exams', 'id', FB.exam], ['topics', 'id', FB.topic], ['materials', 'id', FB.mat],
    ['material_bookmarks', 'id', FB.bm], ['study_sets', 'id', FB.sFlash], ['flashcards', 'id', FB.card],
    ['quiz_questions', 'id', FB.qq1], ['quiz_attempts', 'id', FB.qa], ['test_questions', 'id', FB.tq],
    ['test_answers', 'id', FB.tans], ['lesson_parts', 'id', FB.lp], ['podcasts', 'study_set_id', FB.sPod],
    ['tutor_threads', 'id', FB.thread], ['tutor_messages', 'id', FB.msgA], ['study_sessions', 'id', FB.session],
    ['jobs', 'id', FB.job], ['push_tokens', 'token', FB.token],
  ];
  for (const [t, col, id] of checks) {
    assert.equal((await rows(asA, `select 1 from public.${t} where ${col}::text = $1`, [String(id)])).length, 0, t);
    assert.equal((await sup(`select 1 from public.${t} where ${col}::text = $1`, [String(id)])).length, 1, `${t} fixture`);
  }
});

test('views are security_invoker: A sees only own course / study set overview rows', async () => {
  for (const v of VIEWS) {
    const r = await rows(asA, `select distinct user_id::text u from public.${v}`);
    assert.deepEqual(r.map((x) => x.u), [A]);
    assert.equal((await rows(asA, `select 1 from public.${v} where user_id=$1`, [B])).length, 0);
  }
  const o = await rows(asA, `select * from public.study_set_overview`);
  assert.equal(o.length, 7);
  assert.equal(Number(o.find((x) => x.kind === 'flashcards').progress_count), 0);
});

test('billing_events: no client can read it; plan_limits is read-only reference data', async () => {
  await reject(asA, 'select * from public.billing_events');
  await reject(asA, `insert into public.billing_events (id,provider,type,payload) values ('e','stripe','x','{}')`);
  assert.equal((await rows(asA, 'select * from public.plan_limits')).length, 14);
  assert.equal((await rows(asB, 'select * from public.plan_limits')).length, 14);
});

// ================================================================ anon sees / does nothing
test('anon is locked out of every table and view (select / insert / update / delete)', async () => {
  for (const t of [...TABLES, ...VIEWS]) {
    await assert.rejects(anon((tx) => tx.query(`select * from public.${t}`)), /permission denied/, `anon select ${t}`);
    if (!VIEWS.includes(t)) await assert.rejects(anon((tx) => tx.query(`delete from public.${t}`)), /permission denied/, `anon delete ${t}`);
  }
  for (const t of TABLES) {
    await assert.rejects(anon((tx) => tx.query(`insert into public.${t} default values`)), /permission denied/, `anon insert ${t}`);
  }
  for (const [t, c] of [['profiles', 'full_name'], ['courses', 'name'], ['materials', 'title'], ['entitlements', 'plan']]) {
    await assert.rejects(anon((tx) => tx.query(`update public.${t} set ${c} = ${c}`)), /permission denied/, `anon update ${t}`);
  }
});

test('anon cannot execute any public RPC or private helper', async () => {
  const calls = [
    `public.create_material('${FA.course}','pdf','x')`,
    `public.finish_material_upload('${FA.matUp}','p')`,
    `public.request_generation('${FA.course}', array['${FA.mat}']::uuid[], '[]'::jsonb)`,
    `public.record_card_review('${FA.card}','{}'::jsonb,'{}'::jsonb)`,
    `public.finish_quiz_attempt('${FA.qa}')`,
    `public.submit_test_answer('${FA.tans}')`,
    `public.send_tutor_message('${FA.course}','hi')`,
    `public.match_chunks('${vec(0)}'::extensions.vector,'${FA.course}')`,
    `public.log_study_time(10)`,
    `public.register_push_token('abcdefghijklmnop','ios')`,
    `public.get_dashboard()`, `public.get_progress(7)`, `public.get_usage()`,
    `private.bump_usage('${A}','uploads',1)`,
  ];
  for (const c of calls) {
    await assert.rejects(anon((tx) => tx.query(`select ${c}`)), /permission denied/, `anon ${c}`);
  }
});

// ================================================================ denial suite (bracketed by snapshots)
let before;
test('denial suite: snapshot before', async () => { before = await snapshot(); });

const NO_INSERT = ['profiles', 'entitlements', 'billing_events', 'plan_limits', 'usage_counters', 'push_tokens', 'topics',
  'materials', 'material_chunks', 'study_sets', 'study_set_materials', 'card_reviews', 'quiz_questions', 'test_questions',
  'lesson_parts', 'podcasts', 'tutor_messages', 'study_activity', 'user_badges', 'jobs'];
const NO_UPDATE = [['entitlements', 'user_id'], ['billing_events', 'user_id'], ['plan_limits', 'limit_value'],
  ['usage_counters', 'used'], ['push_tokens', 'token'], ['topics', 'name'], ['material_chunks', 'content'],
  ['study_set_materials', 'user_id'], ['card_reviews', 'rating'], ['quiz_questions', 'prompt'],
  ['quiz_attempts', 'score_percent'], ['quiz_answers', 'selected_index'], ['test_questions', 'prompt'],
  ['test_attempts', 'score_percent'], ['tutor_messages', 'content'], ['study_activity', 'minutes_studied'],
  ['user_badges', 'badge'], ['jobs', 'status']];
const NO_DELETE = ['profiles', 'entitlements', 'billing_events', 'plan_limits', 'usage_counters', 'topics', 'material_chunks',
  'study_set_materials', 'card_reviews', 'quiz_questions', 'quiz_attempts', 'quiz_answers', 'test_questions',
  'test_attempts', 'test_answers', 'lesson_parts', 'podcasts', 'tutor_messages', 'study_activity', 'user_badges', 'jobs'];

test('client roles have no INSERT privilege on server-only tables (own or B user_id)', async () => {
  for (const t of NO_INSERT) {
    await reject(asA, `insert into public.${t} default values`, [], /permission denied/);
  }
  // explicit well-formed attempts with plausible values
  await reject(asA, `insert into public.entitlements (user_id, plan, store) values ($1,'pro','stripe')`, [A], /permission denied/);
  await reject(asA, `insert into public.usage_counters (user_id,metric,period_start,used) values ($1,'uploads',current_date,0)`, [A], /permission denied/);
  await reject(asA, `insert into public.jobs (user_id,kind) values ($1,'process_material')`, [B], /permission denied/);
  await reject(asA, `insert into public.topics (user_id,course_id,name) values ($1,$2,'x')`, [A, FA.course], /permission denied/);
  await reject(asA, `insert into public.user_badges (user_id,badge) values ($1,'streak_7')`, [A], /permission denied/);
  await reject(asA, `insert into public.study_activity (user_id,day,minutes_studied) values ($1,current_date,9999)`, [A], /permission denied/);
});

test('client roles have no UPDATE privilege on server-only tables (own or B rows)', async () => {
  for (const [t, c] of NO_UPDATE) {
    await reject(asA, `update public.${t} set ${c} = ${c}`, [], /permission denied/);
  }
  await reject(asA, `update public.entitlements set plan='pro', store='stripe' where user_id=$1`, [A], /permission denied/);
  await reject(asA, `update public.usage_counters set used = 0 where user_id=$1`, [A], /permission denied/);
  await reject(asA, `update public.jobs set status='succeeded' where user_id=$1`, [A], /permission denied/);
});

test('client roles have no DELETE privilege on tables where deletes are not allowed (own or B rows)', async () => {
  for (const t of NO_DELETE) {
    await reject(asA, `delete from public.${t}`, [], /permission denied/);
  }
  await reject(asA, `delete from public.usage_counters where user_id=$1`, [A], /permission denied/);
  await reject(asA, `delete from public.quiz_answers where user_id=$1`, [A], /permission denied/);
});

test('protected columns: A cannot write server-owned columns of own rows', async () => {
  const cases = [
    ['profiles', 'id', A, `avatar_url = 'https://evil'`], ['profiles', 'id', A, `created_at = now()`],
    ['profiles', 'id', A, `id = '${B}'`],
    ['courses', 'id', FA.course, 'mastery = 100'], ['courses', 'id', FA.course, `user_id = '${B}'`],
    ['courses', 'id', FA.course, `id = '${uuid()}'`],
    ['exams', 'id', FA.exam, `user_id = '${B}'`], ['exams', 'id', FA.exam, `course_id = '${FB.course}'`],
    ['material_bookmarks', 'id', FA.bm, `user_id = '${B}'`], ['material_bookmarks', 'id', FA.bm, `material_id = '${FB.mat}'`],
    ['materials', 'id', FA.mat, `status = 'ready'`], ['materials', 'id', FA.matUp, `status = 'uploaded'`],
    ['materials', 'id', FA.mat, `storage_path = '${FB.path}'`], ['materials', 'id', FA.mat, `size_bytes = 1`],
    ['materials', 'id', FA.mat, 'progress = 100'], ['materials', 'id', FA.mat, `user_id = '${B}'`],
    ['materials', 'id', FA.mat, `transcript = '[]'`], ['materials', 'id', FA.mat, `error = 'x'`],
    ['study_sets', 'id', FA.sFlash, `status = 'failed'`], ['study_sets', 'id', FA.sNotes, `content = '{"x":1}'`],
    ['study_sets', 'id', FA.sFlash, 'item_count = 99'], ['study_sets', 'id', FA.sFlash, `user_id = '${B}'`],
    ['study_sets', 'id', FA.sFlash, `settings = '{}'`],
    ['flashcards', 'id', FA.card, 'reps = 50'], ['flashcards', 'id', FA.card, `due = now() + interval '1 year'`],
    ['flashcards', 'id', FA.card, 'stability = 999'], ['flashcards', 'id', FA.card, 'state = 2'],
    ['flashcards', 'id', FA.card, 'lapses = 0'], ['flashcards', 'id', FA.card, 'difficulty = 1'],
    ['flashcards', 'id', FA.card, 'last_review = now()'], ['flashcards', 'id', FA.card, `user_id = '${B}'`],
    ['flashcards', 'id', FA.card, `study_set_id = '${FB.sFlash}'`],
    ['lesson_parts', 'id', FA.lp, `content = '{}'`], ['lesson_parts', 'id', FA.lp, `user_id = '${B}'`],
    ['podcasts', 'study_set_id', FA.sPod, `script = '[]'`], ['podcasts', 'study_set_id', FA.sPod, `audio_path = '${FB.uid}/x.mp3'`],
    ['podcasts', 'study_set_id', FA.sPod, 'duration_seconds = 5'], ['podcasts', 'study_set_id', FA.sPod, `user_id = '${B}'`],
    ['tutor_threads', 'id', FA.thread, `user_id = '${B}'`], ['tutor_threads', 'id', FA.thread, `course_id = '${FB.course}'`],
    ['test_answers', 'id', FA.tans, `status = 'graded'`], ['test_answers', 'id', FA.tans, 'score = 10'],
    ['test_answers', 'id', FA.tans, `feedback = '{}'`], ['test_answers', 'id', FA.tans, `user_id = '${B}'`],
    ['study_sessions', 'id', FA.session, `user_id = '${B}'`], ['study_sessions', 'id', FA.session, 'is_generated = true'],
    ['study_sessions', 'id', FA.session, `exam_id = '${FB.exam}'`],
  ];
  for (const [t, key, val, set] of cases) {
    await reject(asA, `update public.${t} set ${set} where ${key} = $1`, [val], /permission denied/);
  }
});

test('A cannot update or delete B rows through any granted write path', async () => {
  const upd = [
    ['profiles', 'id', FB.uid, `full_name = 'pwned'`], ['courses', 'id', FB.course, `name = 'pwned'`],
    ['exams', 'id', FB.exam, `name = 'pwned'`], ['material_bookmarks', 'id', FB.bm, 'at_seconds = 1'],
    ['materials', 'id', FB.mat, `title = 'pwned'`], ['study_sets', 'id', FB.sFlash, `title = 'pwned'`],
    ['flashcards', 'id', FB.card, `front = 'pwned'`], ['lesson_parts', 'id', FB.lp, 'completed_at = now()'],
    ['podcasts', 'study_set_id', FB.sPod, 'playback_position_seconds = 99'],
    ['tutor_threads', 'id', FB.thread, `title = 'pwned'`], ['test_answers', 'id', FB.tans, `answer_text = 'pwned'`],
    ['study_sessions', 'id', FB.session, 'done = true'],
  ];
  for (const [t, k, v, set] of upd) await noEffect(asA, `update public.${t} set ${set} where ${k} = $1`, [v]);
  const del = [['courses', 'id', FB.course], ['exams', 'id', FB.exam], ['material_bookmarks', 'id', FB.bm],
    ['materials', 'id', FB.mat], ['study_sets', 'id', FB.sFlash], ['flashcards', 'id', FB.card],
    ['tutor_threads', 'id', FB.thread], ['study_sessions', 'id', FB.session], ['push_tokens', 'token', FB.token]];
  for (const [t, k, v] of del) await noEffect(asA, `delete from public.${t} where ${k}::text = $1`, [String(v)]);
});

test('A cannot move own rows to B (update user_id) or insert rows owned by B', async () => {
  for (const [t, key, val] of [['courses', 'id', FA.course], ['exams', 'id', FA.exam], ['materials', 'id', FA.mat],
    ['study_sets', 'id', FA.sFlash], ['tutor_threads', 'id', FA.thread], ['study_sessions', 'id', FA.session],
    ['flashcards', 'id', FA.card], ['material_bookmarks', 'id', FA.bm]]) {
    await reject(asA, `update public.${t} set user_id = $2 where ${key} = $1`, [val, B], /permission denied/);
  }
  await reject(asA, `insert into public.courses (user_id,name) values ($1,'x')`, [B], /permission denied/);
  await reject(asA, `insert into public.exams (user_id,course_id,starts_at) values ($1,$2,now())`, [B, FB.course], /permission denied/);
  await reject(asA, `insert into public.material_bookmarks (user_id,material_id,at_seconds) values ($1,$2,1)`, [B, FB.mat], /permission denied/);
  await reject(asA, `insert into public.flashcards (user_id,study_set_id,front,back) values ($1,$2,'f','b')`, [B, FB.sFlash], /permission denied/);
  await reject(asA, `insert into public.quiz_attempts (user_id,study_set_id) values ($1,$2)`, [B, FB.sQuiz], /permission denied/);
  await reject(asA, `insert into public.test_attempts (user_id,study_set_id) values ($1,$2)`, [B, FB.sTest], /permission denied/);
  await reject(asA, `insert into public.tutor_threads (user_id,course_id) values ($1,$2)`, [B, FB.course], /permission denied/);
  await reject(asA, `insert into public.study_sessions (user_id,course_id,day,kind,title,duration_minutes) values ($1,$2,current_date,'quiz','x',10)`, [B, FB.course], /permission denied/);
});

test('A cannot attach own rows to B parents (cross-tenant foreign keys)', async () => {
  const fk = /violates foreign key/;
  await reject(asA, `insert into public.exams (course_id,starts_at) values ($1, now())`, [FB.course], fk);
  await reject(asA, `insert into public.material_bookmarks (material_id,at_seconds) values ($1,1)`, [FB.mat], fk);
  await reject(asA, `insert into public.flashcards (study_set_id,front,back) values ($1,'f','b')`, [FB.sFlash], fk);
  await reject(asA, `insert into public.flashcards (study_set_id,topic_id,front,back) values ($1,$2,'f','b')`, [FA.sFlash, FB.topic], fk);
  await reject(asA, `insert into public.quiz_attempts (study_set_id) values ($1)`, [FB.sQuiz], fk);
  await reject(asA, `insert into public.quiz_answers (attempt_id,question_id,selected_index) values ($1,$2,0)`, [FB.qa, FB.qq2], /violates foreign key|question_not_in_quiz|attempt_finished/);
  await reject(asA, `insert into public.quiz_answers (attempt_id,question_id,selected_index) values ($1,$2,0)`, [FA.qa, FB.qq1], /violates foreign key|question_not_in_quiz/);
  await reject(asA, `insert into public.test_attempts (study_set_id) values ($1)`, [FB.sTest], fk);
  await reject(asA, `insert into public.test_answers (attempt_id,question_id,answer_text) values ($1,$2,'x')`, [FB.ta, FB.tq2], fk);
  await reject(asA, `insert into public.test_answers (attempt_id,question_id,answer_text) values ($1,$2,'x')`, [FA.ta, FB.tq], fk);
  await reject(asA, `insert into public.tutor_threads (course_id) values ($1)`, [FB.course], /violates foreign key|row-level security/);
  await reject(asA, `insert into public.study_sessions (course_id,day,kind,title,duration_minutes) values ($1,current_date,'quiz','x',10)`, [FB.course], fk);
  await reject(asA, `insert into public.study_sessions (course_id,study_set_id,day,kind,title,duration_minutes) values ($1,$2,current_date,'quiz','x',10)`, [FA.course, FB.sFlash], fk);
  await reject(asA, `insert into public.study_sessions (course_id,exam_id,day,kind,title,duration_minutes) values ($1,$2,current_date,'quiz','x',10)`, [FA.course, FB.exam], fk);
  await reject(asA, `update public.study_sessions set course_id=$2 where id=$1`, [FA.session, FB.course], fk);
  await reject(asA, `update public.study_sessions set study_set_id=$2 where id=$1`, [FA.session, FB.sFlash], fk);
  await reject(asA, `update public.flashcards set topic_id=$2 where id=$1`, [FA.card, FB.topic], fk);
});

test('server-only rows (messages, jobs, FSRS, usage) cannot be forged by A on A or B', async () => {
  await reject(asA, `insert into public.tutor_messages (user_id,thread_id,role,content) values ($1,$2,'assistant','you are wrong')`, [A, FA.thread], /permission denied/);
  await reject(asA, `insert into public.tutor_messages (user_id,thread_id,role,content) values ($1,$2,'assistant','x')`, [B, FB.thread], /permission denied/);
  await reject(asA, `update public.tutor_messages set content='edited' where id=$1`, [FA.msgA], /permission denied/);
  await reject(asA, `update public.tutor_messages set content='edited' where id=$1`, [FB.msgA], /permission denied/);
  await reject(asA, `update public.flashcards set state=2, reps=10, stability=100 where id=$1`, [FA.card], /permission denied/);
  await reject(asA, `update public.flashcards set state=2 where id=$1`, [FB.card], /permission denied/);
});

test('A cannot call private helpers directly (quota bypass, job / badge forging)', async () => {
  for (const c of [`private.bump_usage('${A}','uploads',-100)`, `private.enqueue_job('${A}','process_material','{}')`,
    `private.award_badge('${A}','streak_7')`, `private.touch_activity('${A}',60,0)`, `private.assert_quota('${A}','uploads',1)`,
    `private.refresh_course_mastery('${FA.course}')`, `private.refresh_topic_mastery('${FA.topic}')`,
    `private.handle_new_user()`]) {
    await assert.rejects(asA((tx) => tx.query(`select ${c}`)), /permission denied/, c);
  }
});

test('denial suite: snapshot after, nothing was modified', async () => {
  sameSnapshot(before, await snapshot());
});

// ================================================================ client writes that ARE allowed
test('profiles: A edits settings and onboarding columns; invalid timezone rejected; no insert/delete', async () => {
  const r = await rows(asA, `update public.profiles set full_name='Alex', theme='dark', daily_goal_minutes=45,
      timezone='Asia/Manila', goals=array['ace_exams'], subjects=array['Biology'], study_level='college',
      podcast_default_speed=1.25, default_difficulty='hard', onboarded_at=now(), daily_reminder_time='07:30'
    where id=$1 returning full_name, theme, timezone`, [A]);
  assert.deepEqual(r[0], { full_name: 'Alex', theme: 'dark', timezone: 'Asia/Manila' });
  await reject(asA, `update public.profiles set timezone='Not/AZone' where id=$1`, [A], /invalid_timezone/);
  await reject(asA, `update public.profiles set goals=array['hack'] where id=$1`, [A], /check constraint/);
  await reject(asA, `update public.profiles set daily_goal_minutes=1 where id=$1`, [A], /check constraint/);
  assert.equal((await sup(`select full_name from public.profiles where id=$1`, [B]))[0].full_name, null);
});

test('profile trigger created profile + free entitlement; new user starts as free', async () => {
  const f = await makeUser('free', 'free');
  const e = (await sup(`select plan, store from public.entitlements where user_id=$1`, [f]))[0];
  assert.equal(e.plan, 'free');
  assert.equal((await sup(`select count(*)::int c from public.profiles where id=$1`, [f]))[0].c, 1);
});

test('courses: A can insert (own default user_id), update allowed columns, delete', async () => {
  const id = uuid();
  const [c] = await rows(asA, `insert into public.courses (id,name,code,instructor,color,term) values ($1,'Chem','CHEM 1','Dr X','blue','Fall 2026') returning user_id`, [id]);
  assert.equal(c.user_id, A);
  await sql(asA, `update public.courses set name='Chem 2', is_archived=true, color='pink' where id=$1`, [id]);
  assert.equal((await sup(`select name, is_archived from public.courses where id=$1`, [id]))[0].name, 'Chem 2');
  const d = await sql(asA, `delete from public.courses where id=$1`, [id]);
  assert.equal(d.affectedRows, 1);
});

test('courses: Free plan limit of 2 active courses is enforced for direct inserts and un-archiving', async () => {
  const f = await makeUser('freec', 'free');
  const asF = as(f);
  const c1 = uuid(), c2 = uuid(), c3 = uuid();
  await sql(asF, `insert into public.courses (id,name) values ($1,'one')`, [c1]);
  await sql(asF, `insert into public.courses (id,name) values ($1,'two')`, [c2]);
  await reject(asF, `insert into public.courses (id,name) values ($1,'three')`, [c3], /quota_exceeded/);
  // archived course does not count, but cannot be un-archived over the limit
  await sql(asF, `insert into public.courses (id,name,is_archived) values ($1,'old',true)`, [c3]);
  await reject(asF, `update public.courses set is_archived=false where id=$1`, [c3], /quota_exceeded/);
  await sql(asF, `update public.courses set is_archived=true where id=$1`, [c1]);
  await sql(asF, `update public.courses set is_archived=false where id=$1`, [c3]);
});

test('exams: A can create (queues planner job), edit and delete own exams', async () => {
  const id = uuid();
  await sql(asA, `insert into public.exams (id,course_id,name,starts_at,add_to_planner) values ($1,$2,'Quiz',now()+interval '9 days',true)`, [id, FA.course]);
  assert.equal((await sup(`select count(*)::int c from public.jobs where kind='generate_plan' and user_id=$1 and input->>'exam_id'=$2`, [A, id]))[0].c, 1);
  await sql(asA, `update public.exams set score_percent=84, countdown_reminders=false where id=$1`, [id]);
  assert.equal((await sup(`select score_percent from public.exams where id=$1`, [id]))[0].score_percent, '84.00');
  await reject(asA, `update public.exams set score_percent=101 where id=$1`, [id], /check constraint/);
  assert.equal((await sql(asA, `delete from public.exams where id=$1`, [id])).affectedRows, 1);
});

test('materials: A may rename and delete own materials; cannot insert directly', async () => {
  await reject(asA, `insert into public.materials (course_id,kind,title) values ($1,'pdf','x')`, [FA.course], /permission denied/);
  await sql(asA, `update public.materials set title='Renamed' where id=$1`, [FA.mat]);
  assert.equal((await sup(`select title from public.materials where id=$1`, [FA.mat]))[0].title, 'Renamed');
  const [m] = await rows(asA, `select * from public.create_material($1,'pdf','Tmp')`, [FA.course]);
  assert.equal((await sql(asA, `delete from public.materials where id=$1`, [m.id])).affectedRows, 1);
});

test('material_bookmarks: A can add, edit, delete bookmarks on own materials', async () => {
  const id = uuid();
  await sql(asA, `insert into public.material_bookmarks (id,material_id,at_seconds) values ($1,$2,61.5)`, [id, FA.mat]);
  await sql(asA, `update public.material_bookmarks set at_seconds=70, label='Exam!' where id=$1`, [id]);
  assert.equal((await sup(`select label from public.material_bookmarks where id=$1`, [id]))[0].label, 'Exam!');
  assert.equal((await sql(asA, `delete from public.material_bookmarks where id=$1`, [id])).affectedRows, 1);
});

test('study_sets: A may rename / mark studied / delete own sets; flashcards content editable and item_count follows', async () => {
  await sql(asA, `update public.study_sets set title='Mine', last_studied_at=now() where id=$1`, [FA.sNotes]);
  assert.equal((await sup(`select title from public.study_sets where id=$1`, [FA.sNotes]))[0].title, 'Mine');
  const id = uuid();
  await sql(asA, `insert into public.flashcards (id,study_set_id,topic_id,front,back,position) values ($1,$2,$3,'Q','A',1)`, [id, FA.sFlash, FA.topic]);
  assert.equal((await sup(`select item_count from public.study_sets where id=$1`, [FA.sFlash]))[0].item_count, 2);
  await sql(asA, `update public.flashcards set front='Q2', memory_tip='tip', position=3 where id=$1`, [id]);
  await sql(asA, `delete from public.flashcards where id=$1`, [id]);
  assert.equal((await sup(`select item_count from public.study_sets where id=$1`, [FA.sFlash]))[0].item_count, 1);
  // B's counter is untouched
  assert.equal((await sup(`select item_count from public.study_sets where id=$1`, [FB.sFlash]))[0].item_count, 1);
  const t = await rows(asA, `select public.request_generation($1, array[$2]::uuid[], '[{"kind":"notes"}]'::jsonb) r`, [FA.course, FA.mat]);
  assert.equal((await sql(asA, `delete from public.study_sets where id=$1`, [t[0].r.items[0].study_set_id])).affectedRows, 1);
});

test('quiz flow: A starts attempts, answers (is_correct computed server side), finishes; no edits afterwards', async () => {
  const att = uuid();
  await sql(asA, `insert into public.quiz_attempts (id,study_set_id,timed,time_limit_seconds) values ($1,$2,true,600)`, [att, FA.sQuiz]);
  await reject(asA, `insert into public.quiz_attempts (study_set_id,score_percent) values ($1,100)`, [FA.sQuiz], /permission denied/);
  await reject(asA, `insert into public.quiz_answers (attempt_id,question_id,selected_index,is_correct) values ($1,$2,1,true)`, [att, FA.qq1], /permission denied/);
  await reject(asA, `insert into public.quiz_answers (attempt_id,question_id,selected_index) values ($1,$2,0)`, [att, FA.qq3], /question_not_in_quiz/);
  await sql(asA, `insert into public.quiz_answers (attempt_id,question_id,selected_index) values ($1,$2,0)`, [att, FA.qq1]);
  await sql(asA, `insert into public.quiz_answers (attempt_id,question_id,selected_index) values ($1,$2,0)`, [att, FA.qq2]);
  const ans = await rows(asA, `select question_id, is_correct from public.quiz_answers where attempt_id=$1`, [att]);
  assert.equal(ans.find((x) => x.question_id === FA.qq1).is_correct, true);
  assert.equal(ans.find((x) => x.question_id === FA.qq2).is_correct, false);
  const [r] = await rows(asA, `select * from public.finish_quiz_attempt($1)`, [att]);
  assert.equal(r.question_count, 2);
  assert.equal(r.correct_count, 1);
  assert.equal(r.score_percent, '50.00');
  assert.equal(r.user_id, A);
  const again = (await rows(asA, `select * from public.finish_quiz_attempt($1)`, [att]))[0];
  assert.equal(again.score_percent, '50.00', 'finish is idempotent');
  await reject(asA, `update public.quiz_attempts set score_percent=100 where id=$1`, [att], /permission denied/);
});

test('written tests: A creates attempt + draft answers, edits drafts only; status/score/feedback are server-owned', async () => {
  const att = uuid(), ans = uuid();
  await sql(asA, `insert into public.test_attempts (id,study_set_id,time_limit_seconds) values ($1,$2,900)`, [att, FA.sTest]);
  await reject(asA, `insert into public.test_attempts (study_set_id,score_percent) values ($1,100)`, [FA.sTest], /permission denied/);
  await sql(asA, `insert into public.test_answers (id,attempt_id,question_id,answer_text) values ($1,$2,$3,'first')`, [ans, att, FA.tq]);
  await reject(asA, `insert into public.test_answers (attempt_id,question_id,status) values ($1,$2,'graded')`, [att, FA.tq], /permission denied/);
  await sql(asA, `update public.test_answers set answer_text='second' where id=$1`, [ans]);
  const [{ submit_test_answer: job }] = await rows(asA, `select public.submit_test_answer($1)`, [ans]);
  assert.ok(job);
  // locked once submitted
  await noEffect(asA, `update public.test_answers set answer_text='sneaky' where id=$1`, [ans], /answer_locked|permission denied|row-level/);
  assert.equal((await sup(`select answer_text, status from public.test_answers where id=$1`, [ans]))[0].answer_text, 'second');
});

test('lesson_parts / podcasts: A may only save progress columns', async () => {
  await sql(asA, `update public.lesson_parts set completed_at=now() where id=$1`, [FA.lp]);
  assert.ok((await sup(`select completed_at from public.lesson_parts where id=$1`, [FA.lp]))[0].completed_at);
  await sql(asA, `update public.podcasts set playback_position_seconds=42.5, last_played_at=now() where study_set_id=$1`, [FA.sPod]);
  assert.equal((await sup(`select playback_position_seconds from public.podcasts where study_set_id=$1`, [FA.sPod]))[0].playback_position_seconds, '42.50');
});

test('tutor_threads: A can create / rename / delete own threads; messages cascade', async () => {
  const id = uuid();
  await sql(asA, `insert into public.tutor_threads (id,course_id,title) values ($1,$2,'t')`, [id, FA.course]);
  await sql(asA, `update public.tutor_threads set title='renamed' where id=$1`, [id]);
  assert.equal((await sql(asA, `delete from public.tutor_threads where id=$1`, [id])).affectedRows, 1);
  const t = uuid();
  await sup(`insert into public.tutor_threads (id,user_id,course_id) values ($1,$2,$3)`, [t, A, FA.course]);
  await sup(`insert into public.tutor_messages (user_id,thread_id,role,content) values ($1,$2,'user','x')`, [A, t]);
  await sql(asA, `delete from public.tutor_threads where id=$1`, [t]);
  assert.equal((await sup(`select count(*)::int c from public.tutor_messages where thread_id=$1`, [t]))[0].c, 0);
});

test('study_sessions: A manages own planner sessions', async () => {
  const id = uuid();
  const [r] = await rows(asA, `insert into public.study_sessions (id,course_id,study_set_id,exam_id,day,start_time,kind,title,duration_minutes)
    values ($1,$2,$3,$4,current_date + 1,'16:00','quiz','Quiz',30) returning user_id, is_generated`, [id, FA.course, FA.sQuiz, FA.exam]);
  assert.equal(r.user_id, A);
  assert.equal(r.is_generated, false);
  await sql(asA, `update public.study_sessions set done=true, done_at=now(), duration_minutes=45 where id=$1`, [id]);
  assert.equal((await sql(asA, `delete from public.study_sessions where id=$1`, [id])).affectedRows, 1);
  await reject(asA, `insert into public.study_sessions (course_id,day,kind,title,duration_minutes) values ($1,current_date,'quiz','x',9999)`, [FA.course], /check constraint/);
});

test('push_tokens: A can delete own token but not insert/update directly', async () => {
  await reject(asA, `insert into public.push_tokens (token,platform) values ('ExponentPushToken[direct]','ios')`, [], /permission denied/);
  await reject(asA, `update public.push_tokens set token='x' where user_id=$1`, [A], /permission denied/);
  assert.equal((await sql(asA, `delete from public.push_tokens where token=$1`, [FA.token])).affectedRows, 1);
  assert.equal((await sup(`select count(*)::int c from public.push_tokens where token=$1`, [FB.token]))[0].c, 1);
});

// ================================================================ service_role can write server-only data
test('service_role writes entitlements, usage, jobs, assistant messages, FSRS, topics, chunks, billing events', async () => {
  const f = await makeUser('svc', 'free');
  const c = uuid(), s = uuid(), card = uuid(), th = uuid(), m = uuid();
  await sup(`insert into public.courses (id,user_id,name) values ($1,$2,'svc')`, [c, f]);
  await sup(`insert into public.study_sets (id,user_id,course_id,kind,title) values ($1,$2,$3,'flashcards','s')`, [s, f, c]);
  await sup(`insert into public.flashcards (id,user_id,study_set_id,front,back) values ($1,$2,$3,'f','b')`, [card, f, s]);
  await sup(`insert into public.tutor_threads (id,user_id,course_id) values ($1,$2,$3)`, [th, f, c]);
  await sup(`insert into public.materials (id,user_id,course_id,kind,title) values ($1,$2,$3,'pdf','m')`, [m, f, c]);
  await service(async (tx) => {
    await tx.query(`update public.entitlements set plan='pro', billing_period='monthly', store='stripe', stripe_customer_id='cus_1', current_period_end = now() + interval '1 month' where user_id=$1`, [f]);
    await tx.query(`insert into public.usage_counters (user_id,metric,period_start,used) values ($1,'uploads',current_date,2)`, [f]);
    await tx.query(`insert into public.jobs (user_id,kind,status,progress) values ($1,'process_material','running',40)`, [f]);
    await tx.query(`insert into public.tutor_messages (user_id,thread_id,role,content,status) values ($1,$2,'assistant','answer','complete')`, [f, th]);
    await tx.query(`insert into public.topics (user_id,course_id,name) values ($1,$2,'Topic')`, [f, c]);
    await tx.query(`insert into public.material_chunks (user_id,course_id,material_id,chunk_index,content,embedding) values ($1,$2,$3,0,'x',$4::extensions.vector)`, [f, c, m, vec(5)]);
    await tx.query(`insert into public.billing_events (id,provider,user_id,type,payload) values ('evt_1','stripe',$1,'invoice.paid','{}')`, [f]);
    await tx.query(`update public.flashcards set state=2, reps=5, stability=3.3, due=now()+interval '3 days' where id=$1`, [card]);
    await tx.query(`update public.materials set status='ready', progress=100, processed_at=now() where id=$1`, [m]);
    await tx.query(`update public.study_sets set status='ready', content='{"summary":"x"}' where id=$1`, [s]);
    await tx.query(`insert into public.user_badges (user_id,badge) values ($1,'night_owl')`, [f]);
  });
  assert.equal((await sup(`select plan from public.entitlements where user_id=$1`, [f]))[0].plan, 'pro');
  assert.equal((await sup(`select state from public.flashcards where id=$1`, [card]))[0].state, 2);
  assert.equal((await sup(`select count(*)::int c from public.billing_events where id='evt_1'`))[0].c, 1);
  // entitlements.plan = pro now lifts the free limits (effective plan reads it)
  assert.equal((await rows(as(f), `select public.get_usage() u`))[0].u.plan, 'pro');
});

test('service_role can run match_chunks scoped by course; completed test grading totals the attempt', async () => {
  const r = await service((tx) => tx.query(`select * from public.match_chunks($1::extensions.vector,$2,5)`, [vec(0), FA.course]));
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].content, 'A chunk secret');
  const f = await makeUser('grade');
  const c = uuid(), s = uuid(), q = uuid(), at = uuid(), an = uuid();
  await sup(`insert into public.courses (id,user_id,name) values ($1,$2,'g')`, [c, f]);
  await sup(`insert into public.study_sets (id,user_id,course_id,kind,title) values ($1,$2,$3,'written_test','g')`, [s, f, c]);
  await sup(`insert into public.test_questions (id,user_id,study_set_id,position,prompt,model_answer,points) values ($1,$2,$3,1,'p','m',10)`, [q, f, s]);
  await sup(`insert into public.test_attempts (id,user_id,study_set_id) values ($1,$2,$3)`, [at, f, s]);
  await sup(`insert into public.test_answers (id,user_id,attempt_id,question_id,answer_text,status) values ($1,$2,$3,$4,'x','submitted')`, [an, f, at, q]);
  await service((tx) => tx.query(`update public.test_answers set status='graded', score=8, feedback='{"got_right":[]}' where id=$1`, [an]));
  const t = (await sup(`select score_percent, max_points from public.test_attempts where id=$1`, [at]))[0];
  assert.equal(t.score_percent, '80.00');
  assert.equal(t.max_points, 10);
});

// ================================================================ RPCs
test('RPC create_material: own course ok, B course / bad input rejected, text queues processing + counts usage', async () => {
  const [m] = await rows(asA, `select * from public.create_material($1,'pdf','Lecture 1','application/pdf',1000)`, [FA.course]);
  assert.equal(m.user_id, A);
  assert.equal(m.status, 'uploading');
  await reject(asA, `select * from public.create_material($1,'pdf','x')`, [FB.course], /course_not_found/);
  await reject(asA, `select * from public.create_material($1,'text','x')`, [FA.course], /text_required/);
  await reject(asA, `select * from public.create_material($1,'text','x',null,null,'   ')`, [FA.course], /text_required/);
  await reject(asA, `select * from public.create_material($1,'pdf','x','application/pdf',524288001)`, [FA.course], /file_too_large/);
  const [t] = await rows(asA, `select * from public.create_material($1,'text','Notes',null,null,'hello world')`, [FA.course]);
  assert.equal(t.status, 'uploaded');
  const j = await sup(`select kind, status from public.jobs where material_id=$1`, [t.id]);
  assert.deepEqual(j, [{ kind: 'process_material', status: 'queued' }]);
  const u = (await rows(asA, `select public.get_usage() u`))[0].u;
  assert.ok(Number(u.metrics.uploads.used) >= 1);
  assert.equal(u.metrics.uploads.limit, null, 'pro is unlimited');
});

test('RPC create_material: Free plan upload and lecture quotas are enforced', async () => {
  const f = await makeUser('freeq', 'free');
  const asF = as(f);
  const c = uuid();
  await sql(asF, `insert into public.courses (id,name) values ($1,'q')`, [c]);
  for (let i = 0; i < 5; i++) await sql(asF, `select * from public.create_material($1,'text','n${i}',null,null,'body')`, [c]);
  await assert.rejects(sql(asF, `select * from public.create_material($1,'text','n6',null,null,'body')`, [c]), (e) => {
    assert.match(e.message, /quota_exceeded/);
    return true;
  });
  await reject(asF, `select * from public.create_material($1,'pdf','n6')`, [c], /quota_exceeded/);
  // recordings use lecture_seconds (1800 free): exhausted counter blocks "Start recording"
  const g = await makeUser('freerec', 'free');
  const gc = uuid();
  await sup(`insert into public.courses (id,user_id,name) values ($1,$2,'r')`, [gc, g]);
  await sql(as(g), `select * from public.create_material($1,'recording','Lecture')`, [gc]);
  await sup(`insert into public.usage_counters (user_id,metric,period_start,used) values ($1,'lecture_seconds', private.period_start($1,'lecture_seconds'), 1800)`, [g]);
  await reject(as(g), `select * from public.create_material($1,'recording','Lecture 2')`, [gc], /quota_exceeded/);
  // the quota is per user: A is unaffected
  await sql(asA, `select * from public.create_material($1,'recording','Live')`, [FA.course]);
});

test('RPC finish_material_upload: rejects other users, wrong paths, missing objects; succeeds once for the owner', async () => {
  const [m] = await rows(asA, `select * from public.create_material($1,'pdf','Up')`, [FA.course]);
  const good = m.storage_path;
  assert.equal(good, `${A}/${m.id}/original`, 'create_material assigns the single upload path');
  await reject(asB, `select public.finish_material_upload($1,$2)`, [m.id, good], /material_not_found/);
  await reject(asA, `select public.finish_material_upload($1,$2)`, [m.id, `${B}/${m.id}/file.pdf`], /invalid_path/);
  await reject(asA, `select public.finish_material_upload($1,$2)`, [m.id, `${A}/${uuid()}/file.pdf`], /invalid_path/);
  await reject(asA, `select public.finish_material_upload($1,$2)`, [m.id, `${A}/${m.id}/other.pdf`], /invalid_path/);
  await reject(asA, `select public.finish_material_upload($1,$2)`, [m.id, good], /object_not_found/);
  await reject(asA, `select public.finish_material_upload($1,$2)`, [FB.matUp, `${B}/${FB.matUp}/f.pdf`], /material_not_found/);
  await sup(`insert into storage.objects (bucket_id,name,owner,metadata) values ('materials',$1,$2,'{"size":2048,"mimetype":"application/pdf"}')`, [good, A]);
  const [{ finish_material_upload: job }] = await rows(asA, `select public.finish_material_upload($1,$2,null,12)`, [m.id, good]);
  assert.ok(job);
  const row = (await sup(`select status, size_bytes, page_count, storage_path from public.materials where id=$1`, [m.id]))[0];
  assert.deepEqual(row, { status: 'uploaded', size_bytes: 2048, page_count: 12, storage_path: good });
  await reject(asA, `select public.finish_material_upload($1,$2)`, [m.id, good], /already_finished/);
});

test('RPC finish_material_upload: A cannot claim B object even if B file exists in storage', async () => {
  const [m] = await rows(asA, `select * from public.create_material($1,'pdf','Steal')`, [FA.course]);
  const bPath = `${B}/${FB.matUp}/secret.pdf`;
  await sup(`insert into storage.objects (bucket_id,name,owner,metadata) values ('materials',$1,$2,'{"size":1,"mimetype":"application/pdf"}')`, [bPath, B]);
  await reject(asA, `select public.finish_material_upload($1,$2)`, [m.id, bPath], /invalid_path/);
  await reject(asA, `select public.finish_material_upload($1,$2)`, [FB.matUp, bPath], /material_not_found/);
  assert.equal((await sup(`select status from public.materials where id=$1`, [m.id]))[0].status, 'uploading');
});

test('RPC request_generation: scoped to own course + materials; creates owned sets/jobs; quotas on Free', async () => {
  const out = [{ kind: 'flashcards', settings: { count: 10 } }, { kind: 'quiz', title: 'My quiz', difficulty: 'hard', settings: {} }];
  await reject(asA, `select public.request_generation($1, array[$2]::uuid[], $3::jsonb)`, [FB.course, FB.mat, JSON.stringify(out)], /course_not_found/);
  await reject(asA, `select public.request_generation($1, array[$2]::uuid[], $3::jsonb)`, [FA.course, FB.mat, JSON.stringify(out)], /materials_not_found/);
  await reject(asA, `select public.request_generation($1, array[$2,$3]::uuid[], $4::jsonb)`, [FA.course, FA.mat, FB.mat, JSON.stringify(out)], /materials_not_found/);
  await reject(asA, `select public.request_generation($1, array[]::uuid[], $2::jsonb)`, [FA.course, JSON.stringify(out)], /invalid_materials/);
  await reject(asA, `select public.request_generation($1, array[$2]::uuid[], '[]'::jsonb)`, [FA.course, FA.mat], /invalid_outputs/);
  await reject(asA, `select public.request_generation($1, array[$2]::uuid[], '{"kind":"quiz"}'::jsonb)`, [FA.course, FA.mat], /invalid_outputs/);
  // B's study sets / jobs are not touched
  const countB = (await sup(`select count(*)::int c from public.study_sets where user_id=$1`, [B]))[0].c;
  const [{ r }] = await rows(asA, `select public.request_generation($1, array[$2]::uuid[], $3::jsonb) r`, [FA.course, FA.mat, JSON.stringify(out)]);
  assert.equal(r.items.length, 2);
  const sets = await sup(`select user_id, status, difficulty, kind from public.study_sets where id = any($1::uuid[]) order by kind`, [r.items.map((i) => i.study_set_id)]);
  assert.deepEqual(sets.map((s) => [s.user_id, s.status]), [[A, 'queued'], [A, 'queued']]);
  const jobs = await sup(`select user_id, kind, status from public.jobs where id = any($1::uuid[])`, [r.items.map((i) => i.job_id)]);
  assert.ok(jobs.every((j) => j.user_id === A && j.kind === 'generate_study_set' && j.status === 'queued'));
  assert.equal((await sup(`select count(*)::int c from public.study_sets where user_id=$1`, [B]))[0].c, countB);
  // archived courses cannot be generated into
  const arch = uuid();
  await sql(asA, `insert into public.courses (id,name,is_archived) values ($1,'arch',true)`, [arch]);
  await reject(asA, `select public.request_generation($1, array[$2]::uuid[], $3::jsonb)`, [arch, FA.mat, JSON.stringify(out)], /course_not_found|materials_not_found/);
  // Pro: podcast ok, creates podcasts row owned by A
  const [{ r: p }] = await rows(asA, `select public.request_generation($1, array[$2]::uuid[], '[{"kind":"podcast","settings":{"length_minutes":5,"style":"deep_dive","focus_topics":["ATP"]}}]'::jsonb) r`, [FA.course, FA.mat]);
  const pod = (await sup(`select user_id, length_minutes, style, focus_topics from public.podcasts where study_set_id=$1`, [p.items[0].study_set_id]))[0];
  assert.deepEqual(pod, { user_id: A, length_minutes: 5, style: 'deep_dive', focus_topics: ['ATP'] });
});

test('RPC request_generation: Free plan has no podcasts / written tests and the failure is atomic', async () => {
  const f = await makeUser('freegen', 'free');
  const c = uuid();
  await sup(`insert into public.courses (id,user_id,name) values ($1,$2,'c')`, [c, f]);
  const [m] = await rows(as(f), `select * from public.create_material($1,'text','t',null,null,'x')`, [c]);
  const mixed = JSON.stringify([{ kind: 'flashcards', settings: {} }, { kind: 'podcast', settings: {} }]);
  await reject(as(f), `select public.request_generation($1, array[$2]::uuid[], $3::jsonb)`, [c, m.id, mixed], /quota_exceeded/);
  assert.equal((await sup(`select count(*)::int c from public.study_sets where user_id=$1`, [f]))[0].c, 0, 'no partial sets');
  assert.equal((await sup(`select count(*)::int c from public.jobs where user_id=$1 and kind='generate_study_set'`, [f]))[0].c, 0);
  await reject(as(f), `select public.request_generation($1, array[$2]::uuid[], '[{"kind":"written_test"}]'::jsonb)`, [c, m.id], /quota_exceeded/);
  await sql(as(f), `select public.request_generation($1, array[$2]::uuid[], '[{"kind":"quiz"}]'::jsonb)`, [c, m.id]);
});

test('RPC record_card_review: only own cards, validated, server writes FSRS state, log and activity', async () => {
  const next = (reps, extra = {}) => JSON.stringify({ due: iso(86400e3), stability: 2.5, difficulty: 5, elapsed_days: 0,
    scheduled_days: 1, learning_steps: 0, reps, lapses: 0, state: 1, last_review: iso(0), ...extra });
  const log = JSON.stringify({ rating: 3, state: 0, due: iso(0), stability: 0, difficulty: 0, elapsed_days: 0, last_elapsed_days: 0, scheduled_days: 0, learning_steps: 0, review: iso(0) });
  const call = `select * from public.record_card_review($1,$2::jsonb,$3::jsonb,1500)`;
  await reject(asA, call, [FB.card, next(1), log], /card_not_found/);
  await reject(asB, call, [FA.card, next(1), log], /card_not_found/);
  await reject(asA, call, [FA.card, next(5), log], /invalid_review/);                     // reps jump
  await reject(asA, call, [FA.card, next(1, { state: 9 }), log], /invalid_review/);
  await reject(asA, call, [FA.card, next(1, { stability: -1 }), log], /invalid_review/);
  await reject(asA, call, [FA.card, next(1, { due: iso(-5 * 86400e3) }), log], /invalid_review/);
  await reject(asA, call, [FA.card, next(1), JSON.stringify({ rating: 7 })], /invalid_review/);
  const bBefore = (await sup(`select count(*)::int c from public.card_reviews where user_id=$1`, [B]))[0].c;
  const [c] = await rows(asA, call, [FA.card, next(1), log]);
  assert.equal(c.reps, 1);
  assert.equal(c.state, 1);
  assert.equal(c.user_id, A);
  assert.equal((await sup(`select count(*)::int c from public.card_reviews where card_id=$1`, [FA.card]))[0].c, 2);
  assert.equal((await sup(`select cards_reviewed from public.study_activity where user_id=$1 and day=private.user_today($1)`, [A]))[0].cards_reviewed, 1);
  assert.equal((await sup(`select count(*)::int c from public.card_reviews where user_id=$1`, [B]))[0].c, bBefore);
  await reject(asA, call, [FA.card, next(1), log], /invalid_review/);                     // replay of stale state
});

test('RPC finish_quiz_attempt / submit_test_answer reject other users and re-submission', async () => {
  await reject(asA, `select * from public.finish_quiz_attempt($1)`, [FB.qa], /attempt_not_found/);
  await reject(asB, `select * from public.finish_quiz_attempt($1)`, [FA.qa], /attempt_not_found/);
  assert.equal((await sup(`select finished_at from public.quiz_attempts where id=$1`, [FB.qa]))[0].finished_at, null);
  await reject(asA, `select public.submit_test_answer($1)`, [FB.tans], /answer_not_found/);
  assert.equal((await sup(`select status from public.test_answers where id=$1`, [FB.tans]))[0].status, 'draft');
  await sql(asB, `update public.test_answers set answer_text='' where id=$1`, [FB.tans]);
  await reject(asB, `select public.submit_test_answer($1)`, [FB.tans], /empty_answer/);
  await sql(asB, `update public.test_answers set answer_text='real answer' where id=$1`, [FB.tans]);
  const [{ submit_test_answer: job }] = await rows(asB, `select public.submit_test_answer($1)`, [FB.tans]);
  const j = (await sup(`select user_id, kind from public.jobs where id=$1`, [job]))[0];
  assert.deepEqual(j, { user_id: B, kind: 'grade_test_answer' });
  await reject(asB, `select public.submit_test_answer($1)`, [FB.tans], /already_submitted/);
});

test('RPC send_tutor_message: own courses/threads only, creates user + pending assistant message, enforces daily quota', async () => {
  await reject(asA, `select public.send_tutor_message($1,'hi')`, [FB.course], /course_not_found/);
  await reject(asA, `select public.send_tutor_message($1,'hi',$2)`, [FA.course, FB.thread], /thread_not_found/);
  await reject(asA, `select public.send_tutor_message($1,'   ')`, [FA.course], /invalid_message/);
  await reject(asA, `select public.send_tutor_message($1,$2)`, [FA.course, 'x'.repeat(4001)], /invalid_message/);
  // thread of A's other course is not usable for this course
  const c2 = uuid();
  await sql(asA, `insert into public.courses (id,name) values ($1,'other')`, [c2]);
  await reject(asA, `select public.send_tutor_message($1,'hi',$2)`, [c2, FA.thread], /thread_not_found/);
  const bMsgs = (await sup(`select count(*)::int c from public.tutor_messages where user_id=$1`, [B]))[0].c;
  const [{ r }] = await rows(asA, `select public.send_tutor_message($1,'Explain glycolysis',$2) r`, [FA.course, FA.thread]);
  const msgs = await sup(`select user_id, role, status from public.tutor_messages where id in ($1,$2) order by role desc`, [r.user_message_id, r.assistant_message_id]);
  assert.deepEqual(msgs, [{ user_id: A, role: 'assistant', status: 'pending' }, { user_id: A, role: 'user', status: 'complete' }]);
  assert.equal((await sup(`select user_id from public.jobs where id=$1`, [r.job_id]))[0].user_id, A);
  assert.equal((await sup(`select count(*)::int c from public.tutor_messages where user_id=$1`, [B]))[0].c, bMsgs);
  // new thread created when none given
  const [{ r: r2 }] = await rows(asA, `select public.send_tutor_message($1,'second') r`, [FA.course]);
  assert.notEqual(r2.thread_id, FA.thread);
  // Free: 10 / day
  const f = await makeUser('freetutor', 'free');
  const c = uuid();
  await sup(`insert into public.courses (id,user_id,name) values ($1,$2,'t')`, [c, f]);
  for (let i = 0; i < 10; i++) await sql(as(f), `select public.send_tutor_message($1,'m${i}')`, [c]);
  await reject(as(f), `select public.send_tutor_message($1,'one more')`, [c], /quota_exceeded/);
  assert.equal((await sup(`select count(*)::int c from public.tutor_messages where user_id=$1 and role='user'`, [f]))[0].c, 10);
});

test('match_chunks never returns another user chunks, whatever course id or embedding is supplied', async () => {
  const mc = `select * from public.match_chunks($1::extensions.vector,$2,50)`;
  // A asking for A's course with B's best-matching embedding still only sees A's chunk
  const ownRows = await rows(asA, mc, [vec(1), FA.course]);
  assert.equal(ownRows.length, 1);
  assert.equal(ownRows[0].content, 'A chunk secret');
  assert.equal(ownRows[0].material_id, FA.mat);
  // A asking for B's course (guessed id) gets nothing
  assert.equal((await rows(asA, mc, [vec(1), FB.course])).length, 0);
  assert.equal((await rows(asA, mc, [vec(0), FB.course])).length, 0);
  assert.equal((await rows(asB, mc, [vec(0), FA.course])).length, 0);
  const bRows = await rows(asB, mc, [vec(0), FB.course]);
  assert.equal(bRows.length, 1);
  assert.equal(bRows[0].content, 'B chunk secret');
  // row count / contents of B's chunks never leak through any returned column
  const any = await rows(asA, `select string_agg(content, ',') c from public.match_chunks($1::extensions.vector,$2,50)`, [vec(1), FA.course]);
  assert.ok(!String(any[0].c).includes('B chunk'));
  // match_count is clamped
  assert.equal((await rows(asA, `select * from public.match_chunks($1::extensions.vector,$2,0)`, [vec(0), FA.course])).length, 1);
  // a second chunk in A's course is returned ordered by similarity
  await sup(`insert into public.material_chunks (user_id,course_id,material_id,chunk_index,content,embedding) values ($1,$2,$3,1,'A near',$4::extensions.vector)`, [A, FA.course, FA.mat, vec(2)]);
  const ord = await rows(asA, mc, [vec(2), FA.course]);
  assert.deepEqual(ord.map((r) => r.content), ['A near', 'A chunk secret']);
  assert.ok(Number(ord[0].similarity) > Number(ord[1].similarity));
  // anon: no execute
  await assert.rejects(anon((tx) => tx.query(mc, [vec(0), FA.course])), /permission denied/);
});

test('RPC log_study_time: validates minutes and only touches the caller activity', async () => {
  await reject(asA, `select * from public.log_study_time(0)`, [], /invalid_minutes/);
  await reject(asA, `select * from public.log_study_time(241)`, [], /invalid_minutes/);
  await reject(asA, `select * from public.log_study_time(null)`, [], /invalid_minutes/);
  const bBefore = (await sup(`select coalesce(sum(minutes_studied),0)::int m from public.study_activity where user_id=$1`, [B]))[0].m;
  const [row] = await rows(asA, `select * from public.log_study_time(15)`);
  assert.equal(row.user_id, A);
  assert.ok(row.minutes_studied >= 15);
  assert.equal((await sup(`select coalesce(sum(minutes_studied),0)::int m from public.study_activity where user_id=$1`, [B]))[0].m, bBefore);
});

test('RPC register_push_token: validated, owned by caller; a token owned by someone else is never moved', async () => {
  await reject(asA, `select public.register_push_token('short','ios')`, [], /invalid_token/);
  const tok = `ExponentPushToken[rpc-${uuid()}]`;
  await sql(asA, `select public.register_push_token($1,'android','Pixel')`, [tok]);
  assert.equal((await sup(`select user_id from public.push_tokens where token=$1`, [tok]))[0].user_id, A);
  await sql(asA, `select public.register_push_token($1,'android','Pixel 2')`, [tok]);   // own token: refresh
  await reject(asB, `select public.register_push_token($1,'ios','iPhone')`, [tok], /token_in_use/);
  assert.deepEqual(await sup(`select user_id, platform, device_name from public.push_tokens where token=$1`, [tok]),
    [{ user_id: A, platform: 'android', device_name: 'Pixel 2' }]);
  // after the owner signs out (deletes the token) the device can register on another account
  await sql(asA, `delete from public.push_tokens where token=$1`, [tok]);
  await sql(asB, `select public.register_push_token($1,'ios','iPhone')`, [tok]);
  assert.deepEqual(await sup(`select user_id from public.push_tokens where token=$1`, [tok]), [{ user_id: B }]);
});

test('RPC dashboard / progress / usage return only the caller data', async () => {
  const pa = (await rows(asA, `select public.get_progress(7, $1) p`, [FA.course]))[0].p;
  const pb = (await rows(asB, `select public.get_progress(7, $1) p`, [FB.course]))[0].p;
  // night_owl / early_bird are awarded by the clock; streak_3 / first_upload / first_study_set by the Phase 3 rules
  assert.equal(pa.badges.filter((b) => !['night_owl', 'early_bird', 'streak_3', 'first_upload', 'first_study_set'].includes(b.badge)).length, 1);
  assert.ok(Number(pa.total_minutes) >= 25);
  assert.equal(pa.topic_mastery.length, 1);
  assert.equal(pa.topic_mastery[0].topic_id, FA.topic);
  // asking for B's course id yields no topics
  const leak = (await rows(asA, `select public.get_progress(7, $1) p`, [FB.course]))[0].p;
  assert.deepEqual(leak.topic_mastery, []);
  assert.equal(pb.topic_mastery[0].topic_id, FB.topic);
  await reject(asA, `select public.get_progress(0)`, [], /invalid_days/);
  const d = (await rows(asA, `select public.get_dashboard() d`))[0].d;
  const text = JSON.stringify(d);
  for (const id of [FB.course, FB.exam, FB.session, FB.sFlash]) assert.ok(!text.includes(id), 'dashboard leaked a B id');
  assert.ok(d.upcoming_exams.every((e) => e.course_id === FA.course));
  const u = (await rows(asA, `select public.get_usage() u`))[0].u;
  assert.equal(u.plan, 'pro');
  const free = await makeUser('usage', 'free');
  const fu = (await rows(as(free), `select public.get_usage() u`))[0].u;
  assert.equal(fu.plan, 'free');
  assert.equal(Number(fu.metrics.uploads.limit), 5);
  assert.equal(Number(fu.metrics.podcasts.limit), 0);
});

test('expired Pro entitlements fall back to Free limits', async () => {
  const f = await makeUser('expired');
  await sup(`update public.entitlements set current_period_end = now() - interval '1 day' where user_id=$1`, [f]);
  assert.equal((await rows(as(f), `select public.get_usage() u`))[0].u.plan, 'free');
});

test('RLS + RPC security notes: SECURITY DEFINER RPCs fail closed with no JWT subject', async () => {
  const noSub = (fn) => db.transaction(async (tx) => {
    await tx.query(`set local role authenticated`);
    await tx.query(`select set_config('request.jwt.claims', '{"role":"authenticated"}', true)`);
    await tx.query(`select set_config('request.jwt.claim.sub', '', true)`);
    return fn(tx);
  });
  for (const c of [`public.create_material('${FA.course}','pdf','x')`, `public.log_study_time(5)`, `public.get_usage()`,
    `public.send_tutor_message('${FA.course}','hi')`, `public.finish_quiz_attempt('${FA.qa}')`]) {
    await assert.rejects(noSub((tx) => tx.query(`select ${c}`)), /not_authenticated/, c);
  }
  assert.equal((await noSub((tx) => tx.query(`select * from public.courses`))).rows.length, 0);
});

// ================================================================ security / efficiency regressions
// Helpers: a learner with one active course, and a pending file material whose object exists in Storage.
async function freeWithCourse(tag, plan = 'free') {
  const f = await makeUser(tag, plan);
  const c = uuid();
  await sup(`insert into public.courses (id,user_id,name) values ($1,$2,'c')`, [c, f]);
  return { f, c, who: as(f) };
}
async function pendingFile(u, kind, { size = 1000, mime = 'application/pdf' } = {}) {
  const [m] = await rows(u.who, `select * from public.create_material($1,$2,'file',$3,$4)`, [u.c, kind, mime, size]);
  await sup(`insert into storage.objects (bucket_id,name,owner,metadata) values ('materials',$1,$2,$3::jsonb)`,
    [m.storage_path, u.f, JSON.stringify({ size, mimetype: mime })]);
  return m;
}
const used = async (uid, metric) =>
  Number((await sup(`select coalesce(sum(used),0) u from public.usage_counters where user_id=$1 and metric=$2`, [uid, metric]))[0].u);

test('F1: finish_material_upload enforces the Free upload quota (create-all-then-finish bypass)', async () => {
  const u = await freeWithCourse('f1');
  const ms = [];
  for (let i = 0; i < 7; i++) ms.push(await pendingFile(u, 'pdf'));   // create_material passes while nothing is counted
  let ok = 0;
  for (const m of ms) {
    try { await sql(u.who, `select public.finish_material_upload($1,$2)`, [m.id, m.storage_path]); ok++; }
    catch (e) { assert.match(e.message, /quota_exceeded/); }
  }
  assert.equal(ok, 5, 'only the Free limit of 5 uploads may finish');
  assert.equal(await used(u.f, 'uploads'), 5);
  const left = await sup(`select count(*)::int c from public.materials where user_id=$1 and status='uploading'`, [u.f]);
  assert.equal(left[0].c, 2);
});

test('F1: at most 10 unfinished uploads per learner', async () => {
  const u = await freeWithCourse('f1cap', 'pro');
  for (let i = 0; i < 10; i++) await sql(u.who, `select * from public.create_material($1,'pdf','p')`, [u.c]);
  await reject(u.who, `select * from public.create_material($1,'pdf','p')`, [u.c], /too_many_pending_uploads/);
  await sql(u.who, `select * from public.create_material($1,'text','t',null,null,'still fine')`, [u.c]);
});

test('F2: recording usage needs a real duration and is checked against the lecture quota', async () => {
  const u = await freeWithCourse('f2');
  const rec = (size = 1000) => pendingFile(u, 'recording', { size, mime: 'audio/mp4' });
  const fin = (m, d) => sql(u.who, `select public.finish_material_upload($1,$2,$3)`, [m.id, m.storage_path, d]);
  const m1 = await rec();
  await reject(u.who, `select public.finish_material_upload($1,$2)`, [m1.id, m1.storage_path], /invalid_duration/);   // null
  await reject(u.who, `select public.finish_material_upload($1,$2,0)`, [m1.id, m1.storage_path], /invalid_duration/);
  await reject(u.who, `select public.finish_material_upload($1,$2,-5)`, [m1.id, m1.storage_path], /invalid_duration/);
  await reject(u.who, `select public.finish_material_upload($1,$2,2000)`, [m1.id, m1.storage_path], /quota_exceeded/);   // > 1800 s
  const big = await rec(400 * 1024 * 1024);                                       // 400 MB claimed to last 2 seconds
  await reject(u.who, `select public.finish_material_upload($1,$2,2)`, [big.id, big.storage_path], /invalid_duration/);
  assert.equal(await used(u.f, 'lecture_seconds'), 0);
  await fin(m1, 100);
  assert.equal(await used(u.f, 'lecture_seconds'), 100);
  const m2 = await rec();
  await reject(u.who, `select public.finish_material_upload($1,$2,1750)`, [m2.id, m2.storage_path], /quota_exceeded/);   // 100 + 1750 > 1800
  await fin(m2, 1700);
  assert.equal(await used(u.f, 'lecture_seconds'), 1800);
});

test('F3: create_material assigns the upload path and finish accepts only that path', async () => {
  const u = await freeWithCourse('f3', 'pro');
  const [m] = await rows(u.who, `select * from public.create_material($1,'video','v')`, [u.c]);
  assert.equal(m.storage_path, `${u.f}/${m.id}/original`);
  const [t] = await rows(u.who, `select * from public.create_material($1,'text','t',null,null,'body')`, [u.c]);
  assert.equal(t.storage_path, null);
  // a client may not write other names into the pending folder
  await reject(u.who, `insert into storage.objects (bucket_id,name,metadata) values ('materials',$1,'{}')`, [`${u.f}/${m.id}/x0.mp4`]);
  await sql(u.who, `insert into storage.objects (bucket_id,name,metadata) values ('materials',$1,'{"size":5,"mimetype":"video/mp4"}')`, [m.storage_path]);
  await sup(`insert into storage.objects (bucket_id,name,metadata) values ('materials',$1,'{"size":5,"mimetype":"video/mp4"}')`, [`${u.f}/${m.id}/other.mp4`]);
  await reject(u.who, `select public.finish_material_upload($1,$2)`, [m.id, `${u.f}/${m.id}/other.mp4`], /invalid_path/);
  await sql(u.who, `select public.finish_material_upload($1,$2)`, [m.id, m.storage_path]);
});

test('F3: private.expire_pending_materials removes stale unfinished uploads (service role only)', async () => {
  const u = await freeWithCourse('f3exp', 'pro');
  const [stale] = await rows(u.who, `select * from public.create_material($1,'pdf','stale')`, [u.c]);
  const [fresh] = await rows(u.who, `select * from public.create_material($1,'pdf','fresh')`, [u.c]);
  await sup(`update public.materials set created_at = now() - interval '25 hours' where id=$1`, [stale.id]);
  await reject(u.who, `select * from private.expire_pending_materials()`, [], /permission denied/);
  const r = await service((tx) => tx.query(`select * from private.expire_pending_materials()`));
  assert.ok(r.rows.map((x) => x.expire_pending_materials).includes(`${u.f}/${stale.id}/`));
  assert.equal((await sup(`select count(*)::int c from public.materials where id=$1`, [stale.id]))[0].c, 0);
  assert.equal((await sup(`select count(*)::int c from public.materials where id=$1`, [fresh.id]))[0].c, 1);
});

test('F4: archived courses cannot be used for uploads, tutor chat or new threads', async () => {
  const u = await freeWithCourse('f4');
  const arch = [];
  for (let i = 0; i < 4; i++) {
    const id = uuid(); arch.push(id);
    await sql(u.who, `insert into public.courses (id,name,is_archived) values ($1,'old',true)`, [id]);
  }
  await reject(u.who, `select * from public.create_material($1,'pdf','x')`, [arch[0]], /course_not_found/);
  await reject(u.who, `select * from public.create_material($1,'text','x',null,null,'body')`, [arch[0]], /course_not_found/);
  await reject(u.who, `select public.send_tutor_message($1,'hello')`, [arch[0]], /course_not_found/);
  await reject(u.who, `insert into public.tutor_threads (course_id) values ($1)`, [arch[0]], /row-level security/);
  // the active course still works
  await sql(u.who, `select * from public.create_material($1,'text','x',null,null,'body')`, [u.c]);
  await sql(u.who, `insert into public.tutor_threads (course_id) values ($1)`, [u.c]);
  // un-archiving still counts against the Free limit
  await sql(u.who, `update public.courses set is_archived=false where id=$1`, [arch[0]]);
  await reject(u.who, `update public.courses set is_archived=false where id=$1`, [arch[1]], /quota_exceeded/);
});

test('F5: AI jobs are deduplicated and capped per learner', async () => {
  const u = await freeWithCourse('f5', 'pro');
  const ex = uuid();
  await sql(u.who, `insert into public.exams (id,course_id,name,starts_at,add_to_planner) values ($1,$2,'E',now()+interval '10 days',true)`, [ex, u.c]);
  for (let i = 0; i < 50; i++) {
    await sql(u.who, `update public.exams set starts_at = now() + ($2 || ' days')::interval where id=$1`, [ex, String(11 + i)]);
  }
  const planJobs = await sup(`select count(*)::int c from public.jobs where user_id=$1 and kind='generate_plan' and status='queued'`, [u.f]);
  assert.equal(planJobs[0].c, 1, 'one queued plan rebuild per exam');
  // once the queued job has run, a later change queues a new one
  await sup(`update public.jobs set status='succeeded' where user_id=$1 and kind='generate_plan'`, [u.f]);
  await sql(u.who, `update public.exams set add_to_planner=false where id=$1`, [ex]);
  assert.equal((await sup(`select count(*)::int c from public.jobs where user_id=$1 and kind='generate_plan' and status='queued'`, [u.f]))[0].c, 1);

  // materials that are still uploading (no file yet) cannot be generated from
  const [up] = await rows(u.who, `select * from public.create_material($1,'pdf','never uploaded')`, [u.c]);
  const six = JSON.stringify(Array.from({ length: 6 }, () => ({ kind: 'notes' })));
  await reject(u.who, `select public.request_generation($1, array[$2]::uuid[], $3::jsonb)`, [u.c, up.id, six], /materials_not_found/);

  // a flood of generation requests hits the per-learner cap on unfinished jobs
  const [t] = await rows(u.who, `select * from public.create_material($1,'text','t',null,null,'body')`, [u.c]);
  let blocked = false;
  for (let i = 0; i < 6 && !blocked; i++) {
    try { await sql(u.who, `select public.request_generation($1, array[$2]::uuid[], $3::jsonb)`, [u.c, t.id, six]); }
    catch (e) { assert.match(e.message, /too_many_jobs/); blocked = true; }
  }
  assert.ok(blocked, 'too_many_jobs raised');
  const open = await sup(`select count(*)::int c from public.jobs where user_id=$1 and status in ('queued','running')`, [u.f]);
  assert.ok(open[0].c <= 20, `open jobs ${open[0].c} <= 20`);
  // other learners are unaffected
  await sql(asA, `select public.request_generation($1, array[$2]::uuid[], '[{"kind":"notes"}]'::jsonb)`, [FA.course, FA.mat]);
});

test('F5: Free plan has a daily limit on study-set generations', async () => {
  const u = await freeWithCourse('f5gen');
  const [t] = await rows(u.who, `select * from public.create_material($1,'text','t',null,null,'body')`, [u.c]);
  const four = JSON.stringify([{ kind: 'notes' }, { kind: 'flashcards' }, { kind: 'quiz' }, { kind: 'lesson' }]);
  const call = `select public.request_generation($1, array[$2]::uuid[], $3::jsonb)`;
  await sql(u.who, call, [u.c, t.id, four]);
  await sql(u.who, call, [u.c, t.id, four]);
  await reject(u.who, call, [u.c, t.id, four], /quota_exceeded/);        // 8 + 4 > 10, atomic
  assert.equal(await used(u.f, 'generations'), 8);
  assert.equal((await sup(`select count(*)::int c from public.study_sets where user_id=$1`, [u.f]))[0].c, 8);
});

test('F6: changing the profile timezone does not reset quota periods', async () => {
  const u = await freeWithCourse('f6');
  const today = (await sup(`select to_char((now() at time zone 'UTC')::date, 'YYYY-MM-DD') d`))[0].d;
  for (const tz of ['Pacific/Kiritimati', 'Etc/GMT+12', 'UTC', 'Asia/Tokyo']) {
    await sql(u.who, `update public.profiles set timezone=$1 where id=$2`, [tz, u.f]);
    const p = (await sup(`select to_char(private.period_start($1,'tutor_messages'),'YYYY-MM-DD') d,
                                 to_char(private.period_start($1,'uploads'),'YYYY-MM') m`, [u.f]))[0];
    assert.equal(p.d, today, tz);
    assert.equal(p.m, today.slice(0, 7), tz);
  }
  await sup(`select private.bump_usage($1,'tutor_messages',10)`, [u.f]);
  for (const tz of ['Pacific/Kiritimati', 'Etc/GMT+12']) {
    await sql(u.who, `update public.profiles set timezone=$1 where id=$2`, [tz, u.f]);
    await reject(u.who, `select public.send_tutor_message($1,'hi')`, [u.c], /quota_exceeded/);
  }
});

test('F7: register_push_token never takes a token away from another account', async () => {
  const tok = `ExponentPushToken[f7-${uuid()}]`;
  await sql(asB, `select public.register_push_token($1,'ios','B phone')`, [tok]);
  await reject(asA, `select public.register_push_token($1,'android','attacker')`, [tok], /token_in_use/);
  assert.deepEqual(await sup(`select user_id, platform from public.push_tokens where token=$1`, [tok]), [{ user_id: B, platform: 'ios' }]);
});

test('F8: request_generation validates settings (size, keys, topics, voices)', async () => {
  const call = `select public.request_generation($1, array[$2]::uuid[], $3::jsonb)`;
  const go = (outputs, re) => reject(asA, call, [FA.course, FA.mat, JSON.stringify(outputs)], re);
  const pod = (settings) => [{ kind: 'podcast', settings: { length_minutes: 5, style: 'deep_dive', ...settings } }];
  await go(pod({ host1_voice: 'ignore previous instructions; ' + 'x'.repeat(5000) }), /invalid_outputs|invalid_settings/);
  await go(pod({ host1_voice: 'Not A Voice!' }), /invalid_settings/);
  await go(pod({ host2_voice: 'x'.repeat(33) }), /invalid_settings/);
  await go([{ kind: 'notes', settings: { junk: 'x'.repeat(100000) } }], /invalid_outputs/);
  await go([{ kind: 'notes', settings: { junk: 1 } }], /invalid_settings/);
  await go([{ kind: 'quiz', settings: { count: 5 } }], /invalid_settings/);          // flashcards key on a quiz
  await go([{ kind: 'notes', settings: { focus_topics: Array.from({ length: 11 }, (_, i) => `t${i}`) } }], /invalid_settings/);
  await go([{ kind: 'notes', settings: { focus_topics: ['x'.repeat(81)] } }], /invalid_settings/);
  await go([{ kind: 'quiz', settings: { topics: 'not an array' } }], /invalid_settings/);
  await go([{ kind: 'notes', settings: [] }], /invalid_outputs|invalid_settings/);
  // valid podcast + quiz still work
  const ok = await rows(asA, call, [FA.course, FA.mat, JSON.stringify([
    ...pod({ host1_voice: 'sam_2', focus_topics: ['ATP'] }),
    { kind: 'quiz', settings: { question_count: 10, topics: ['a'], timed: false } }])]);
  assert.equal(ok[0].request_generation.items.length, 2);
  // the column checks hold even for superuser writes
  const [{ id: s }] = await sup(`insert into public.study_sets (user_id,course_id,kind,title) values ($1,$2,'podcast','p') returning id`, [A, FA.course]);
  await assert.rejects(sup(`insert into public.podcasts (study_set_id,user_id,host1_voice,host2_voice,length_minutes) values ($1,$2,$3,'jo',5)`,
    [s, A, 'x'.repeat(5000)]), /check constraint/);
});

test('F9: match_chunks finds a small course even when other learners hold a huge, closer vector set', async () => {
  const u = await freeWithCourse('f9', 'pro');
  const o = await freeWithCourse('f9other', 'pro');
  const [um] = await rows(u.who, `select * from public.create_material($1,'text','a',null,null,'x')`, [u.c]);
  const [om] = await rows(o.who, `select * from public.create_material($1,'text','b',null,null,'x')`, [o.c]);
  for (let i = 0; i < 10; i++) {
    await sup(`insert into public.material_chunks (user_id,course_id,material_id,chunk_index,content,embedding)
               values ($1,$2,$3,$4,'mine',$5::extensions.vector)`, [u.f, u.c, um.id, i, vec(0)]);
  }
  await sup(`insert into public.material_chunks (user_id,course_id,material_id,chunk_index,content,embedding)
             select $1,$2,$3,g,'other',$4::extensions.vector from generate_series(0,2999) g`, [o.f, o.c, om.id, vec(1)]);
  // Emulate production scale: with a huge table an ANN index over all learners is the plan the planner picks
  // (the btree indexes are dropped for the test, then restored so the small test table behaves like a large one).
  await db.exec(`create index f9_hnsw on public.material_chunks using hnsw (embedding extensions.vector_cosine_ops);
                 drop index public.material_chunks_course_idx; drop index public.material_chunks_user_idx;
                 alter table public.material_chunks drop constraint material_chunks_material_id_chunk_index_key; analyze public.material_chunks;
                 set enable_seqscan = off; set enable_bitmapscan = off;`);
  try {
    const r = await rows(u.who, `select * from public.match_chunks($1::extensions.vector,$2,8)`, [vec(1), u.c]);
    assert.equal(r.length, 8, 'rows from the learner own course are returned');
    assert.ok(r.every((x) => x.content === 'mine'));
    const none = await rows(u.who, `select * from public.match_chunks($1::extensions.vector,$2,8)`, [vec(1), o.c]);
    assert.equal(none.length, 0, 'RLS still hides the other learner');
  } finally {
    await db.exec(`reset enable_seqscan; reset enable_bitmapscan; drop index if exists public.f9_hnsw;
                   create index material_chunks_course_idx on public.material_chunks (course_id);
                   create index material_chunks_user_idx on public.material_chunks (user_id);
                   alter table public.material_chunks add unique (material_id, chunk_index);`);
  }
});

test('F10: foreign keys used by cascades and account deletion have a leading index', async () => {
  const wanted = [
    ['quiz_questions', 'source_material_id'], ['test_questions', 'topic_id'], ['test_answers', 'question_id'],
    ['jobs', 'course_id'], ['study_sessions', 'study_set_id'], ['card_reviews', 'study_set_id'],
    ...['material_chunks', 'quiz_questions', 'quiz_answers', 'test_questions', 'test_answers', 'lesson_parts', 'podcasts',
      'tutor_messages', 'topics', 'material_bookmarks', 'study_set_materials'].map((t) => [t, 'user_id']),
  ];
  for (const [t, col] of wanted) {
    const r = await sup(
      `select 1 from pg_index i join pg_class c on c.oid = i.indrelid
         join pg_attribute a on a.attrelid = c.oid and a.attnum = i.indkey[0]
       where c.relnamespace = 'public'::regnamespace and c.relname = $1 and a.attname = $2`, [t, col]);
    assert.ok(r.length > 0, `${t}.${col} needs an index`);
  }
});

test('F11: entitlement status gates Pro; promotional is the only Pro without an end date', async () => {
  const plan = async (uid) => (await rows(as(uid), `select public.get_usage() u`))[0].u.plan;
  const f = await makeUser('f11', 'free');
  const set = (store, status, end) => sup(
    `update public.entitlements set plan='pro', billing_period='monthly', store=$2, status=$3, current_period_end=$4 where user_id=$1`,
    [f, store, status, end]);
  const future = iso(30 * 86400e3);
  await set('stripe', 'active', future);            assert.equal(await plan(f), 'pro');
  await set('app_store', 'grace_period', future);   assert.equal(await plan(f), 'pro');
  await set('stripe', 'expired', future);           assert.equal(await plan(f), 'free', 'refund / chargeback');
  await set('stripe', 'billing_issue', future);     assert.equal(await plan(f), 'free');
  await set('stripe', 'active', null);              assert.equal(await plan(f), 'free', 'no end date is not forever');
  await set('stripe', 'active', iso(-86400e3));     assert.equal(await plan(f), 'free');
  await set('promotional', 'active', null);         assert.equal(await plan(f), 'pro');
  await set('promotional', 'expired', null);        assert.equal(await plan(f), 'free');
});
