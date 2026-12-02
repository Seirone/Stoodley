// Product gaps (migrations 20261204000100..0500): link materials, material_overview, profiles.school,
// notification inbox, search_library. Every learner call goes through the real grants / RLS / RPCs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { createDb, createUser, asUser, asAnon } from './harness.mjs';

const db = await createDb({ seed: false });
const sup = async (text, params = []) => (await db.query(text, params)).rows;
const SEC = /permission denied|row-level security|not_authenticated/i;

/** A learner with one course. plan 'free' (default) or 'pro'. */
async function learner(plan = 'pro', { device = false } = {}) {
  const id = await createUser(db);
  if (plan === 'pro') await sup(`update public.entitlements set plan='pro', store='promotional' where user_id=$1`, [id]);
  if (device) await sup(`insert into public.push_tokens (user_id, token, platform) values ($1,$2,'ios')`, [id, `ExponentPushToken[${uuid()}]`]);
  const course = uuid();
  await sup(`insert into public.courses (id,user_id,name,code,color,term) values ($1,$2,'Biology 101','BIO 101','green','Fall 2026')`, [course, id]);
  const as = (fn) => asUser(db, id, fn);
  const rows = async (text, params = []) => (await as((tx) => tx.query(text, params))).rows;
  return { id, course, as, rows };
}

const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const MP3 = 'https://cdn.example.org/lectures/week-1.mp3';

/* ------------------------------------------------------------------ 1. link materials */

test('create_link_material inserts an uploaded link material, charges one upload and queues process_material', async () => {
  const u = await learner('pro');
  const [{ r }] = await u.rows(`select public.create_link_material($1,$2,'video',null) r`, [u.course, YT]);
  assert.ok(r.job_id);
  assert.equal(r.material.status, 'uploaded');
  assert.equal(r.material.kind, 'video');
  assert.equal(r.material.source_url, YT);
  assert.equal(r.material.storage_path, null);
  assert.equal(r.material.title, 'Video link');

  const [job] = await sup(`select * from public.jobs where id=$1`, [r.job_id]);
  assert.equal(job.kind, 'process_material');
  assert.equal(job.material_id, r.material.id);
  assert.deepEqual(job.input, { material_id: r.material.id, title_from_source: true });
  assert.deepEqual(job.usage_charges.map((c) => [c.metric, c.amount]), [['uploads', 1]]);
  const [usage] = await sup(`select used from public.usage_counters where user_id=$1 and metric='uploads'`, [u.id]);
  assert.equal(Number(usage.used), 1);

  // explicit title, trimmed; title_from_source false
  const [{ r: r2 }] = await u.rows(`select public.create_link_material($1,$2,'audio','  Week 1  ') r`, [u.course, MP3]);
  assert.equal(r2.material.title, 'Week 1');
  const [job2] = await sup(`select input from public.jobs where id=$1`, [r2.job_id]);
  assert.equal(job2.input.title_from_source, false);
});

test('create_link_material validates the URL, the kind, the title and the course', async () => {
  const u = await learner('pro');
  const other = await learner('pro');
  const call = (url, kind = 'video', title = null, course = u.course) =>
    u.as((tx) => tx.query(`select public.create_link_material($1,$2,$3::public.material_kind,$4)`, [course, url, kind, title]));
  for (const bad of ['http://www.youtube.com/watch?v=dQw4w9WgXcQ', 'ftp://x.org/a.mp3', 'https://', 'not a url',
    'https://user:pw@evil.example/a.mp3', 'https://exa mple.org/a.mp3', `https://x.org/${'a'.repeat(2050)}`, '']) {
    await assert.rejects(call(bad), /invalid_url/, bad);
  }
  for (const kind of ['pdf', 'recording', 'text', 'image']) await assert.rejects(call(MP3, kind), /unsupported_link/);
  await assert.rejects(call(MP3, 'audio', 'x'.repeat(201)), /invalid_title/);
  await assert.rejects(call(MP3, 'audio', null, other.course), /course_not_found/);
  await sup(`update public.courses set is_archived=true where id=$1`, [u.course]);
  await assert.rejects(call(MP3), /course_not_found/);
  await assert.rejects(asAnon(db, (tx) => tx.query(`select public.create_link_material($1,$2,'video')`, [u.course, MP3])), SEC);
  assert.equal((await sup(`select count(*)::int c from public.materials where user_id=$1`, [u.id]))[0].c, 0);
});

test('create_link_material respects the Free uploads quota', async () => {
  const u = await learner('free');
  await sup(`insert into public.usage_counters (user_id,metric,period_start,used)
             values ($1,'uploads',private.period_start($1,'uploads'),5)`, [u.id]);
  await assert.rejects(u.rows(`select public.create_link_material($1,$2,'video')`, [u.course, YT]), (e) => {
    assert.equal(e.message, 'quota_exceeded');
    assert.equal(JSON.parse(e.detail).metric, 'uploads');
    return true;
  });
});

test('source_url constraints: https only, audio/video only, never together with a file or text', async () => {
  const u = await learner('pro');
  const ins = (kind, extra) =>
    sup(`insert into public.materials (user_id,course_id,kind,title,source_url,storage_path,text_content)
         values ($1,$2,$3,'t',$4,$5,$6)`, [u.id, u.course, kind, extra.url ?? MP3, extra.path ?? null, extra.text ?? null]);
  await assert.rejects(ins('audio', { url: 'http://x.org/a.mp3' }), /check constraint/);
  await assert.rejects(ins('pdf', {}), /materials_source_url_shape/);
  await assert.rejects(ins('audio', { path: `${u.id}/x/original` }), /materials_source_url_shape/);
  await ins('audio', {});
  await ins('video', { url: YT });
});

test('learners cannot write source_url directly and cannot see another learner\'s link', async () => {
  const a = await learner('pro');
  const b = await learner('pro');
  const [{ r }] = await a.rows(`select public.create_link_material($1,$2,'video') r`, [a.course, YT]);
  await assert.rejects(a.rows(`update public.materials set source_url='https://evil.example/x.mp4' where id=$1`, [r.material.id]), /permission denied/);
  assert.equal((await b.rows(`select * from public.materials where id=$1`, [r.material.id])).length, 0);
  assert.equal((await b.rows(`select * from public.material_overview where id=$1`, [r.material.id])).length, 0);
});

/* ------------------------------------------------------------------ 2. material_overview */

test('material_overview: own rows only, with course name/colour, no transcript; media index exists', async () => {
  const a = await learner('pro');
  const b = await learner('pro');
  await sup(`insert into public.materials (user_id,course_id,kind,status,title,transcript) values ($1,$2,'video','ready','Lecture','[]')`, [a.id, a.course]);
  await sup(`insert into public.materials (user_id,course_id,kind,status,title,text_content) values ($1,$2,'text','ready','Notes','x')`, [a.id, a.course]);
  const rows = await a.rows(`select * from public.material_overview order by created_at desc`);
  assert.equal(rows.length, 2);
  const v = rows.find((r) => r.kind === 'video');
  assert.equal(v.course_name, 'Biology 101');
  assert.equal(v.course_color, 'green');
  assert.equal(v.course_is_archived, false);
  assert.ok(!('transcript' in v) && !('text_content' in v));
  assert.equal((await b.rows(`select * from public.material_overview`)).length, 0);
  await assert.rejects(asAnon(db, (tx) => tx.query(`select * from public.material_overview`)), SEC);
  assert.equal((await sup(`select count(*)::int c from pg_indexes where indexname='materials_user_media_idx'`))[0].c, 1);
});

/* ------------------------------------------------------------------ 3. profiles.school */

test('profiles.school: learner can set, trim-checked, 1..120, null clears; not someone else\'s', async () => {
  const a = await learner('pro');
  const b = await learner('pro');
  const [p] = await a.rows(`update public.profiles set school='Ateneo de Manila' where id=$1 returning school`, [a.id]);
  assert.equal(p.school, 'Ateneo de Manila');
  await assert.rejects(a.rows(`update public.profiles set school=' padded ' where id=$1`, [a.id]), /check constraint/);
  await assert.rejects(a.rows(`update public.profiles set school='' where id=$1`, [a.id]), /check constraint/);
  await assert.rejects(a.rows(`update public.profiles set school=$2 where id=$1`, [a.id, 'x'.repeat(121)]), /check constraint/);
  await a.rows(`update public.profiles set school=null where id=$1`, [a.id]);
  const r = await b.as((tx) => tx.query(`update public.profiles set school='Hacked' where id=$1`, [a.id]));
  assert.equal(r.affectedRows, 0);
  assert.equal((await sup(`select school from public.profiles where id=$1`, [a.id]))[0].school, null);
});

/* ------------------------------------------------------------------ 4. notification inbox */

async function note(user, { kind = 'study_set_ready', status = 'sent', data = { title: 'Cells' }, key = uuid() } = {}) {
  const [r] = await sup(
    `insert into public.notification_log (user_id, kind, dedupe_key, data, status, tickets, error)
     values ($1,$2,$3,$4,$5,'[{"token":"ExponentPushToken[secret]"}]','boom') returning id`,
    [user, kind, key, JSON.stringify(data), status]);
  return Number(r.id);
}

test('inbox: own delivered rows only (failed hidden), outbox internals not selectable', async () => {
  const a = await learner('pro');
  const b = await learner('pro');
  const ids = {};
  for (const s of ['pending', 'sending', 'sent', 'skipped', 'failed']) ids[s] = await note(a.id, { status: s });
  await note(b.id);

  const rows = await a.rows(`select id, user_id, kind, data, created_at, read_at from public.notification_log order by id`);
  assert.deepEqual(rows.map((r) => Number(r.id)), [ids.pending, ids.sending, ids.sent, ids.skipped]);
  assert.ok(rows.every((r) => r.user_id === a.id && r.read_at === null));
  for (const col of ['tickets', 'error', 'dedupe_key', 'status', 'attempts', '*']) {
    await assert.rejects(a.rows(`select ${col} from public.notification_log`), /permission denied/, col);
  }
  await assert.rejects(a.rows(`update public.notification_log set read_at=now()`), /permission denied/);
  await assert.rejects(a.rows(`delete from public.notification_log`), /permission denied/);
  await assert.rejects(a.rows(`insert into public.notification_log (user_id,kind,dedupe_key) values ($1,'daily_reminder','x')`, [a.id]), /permission denied/);
  await assert.rejects(asAnon(db, (tx) => tx.query(`select id from public.notification_log`)), SEC);
  // unread badge query shape (PostgREST head count)
  const [{ c }] = await a.rows(`select count(id)::int c from public.notification_log where read_at is null`);
  assert.equal(c, 4);
});

test('mark_notifications_read: by ids or all, own rows only, idempotent', async () => {
  const a = await learner('pro');
  const b = await learner('pro');
  const n1 = await note(a.id);
  const n2 = await note(a.id);
  const n3 = await note(a.id);
  const failed = await note(a.id, { status: 'failed' });
  const theirs = await note(b.id);

  const mark = (u, ids) => u.rows(`select public.mark_notifications_read($1::bigint[]) n`, [ids]);
  assert.equal((await mark(a, [n1, theirs, failed]))[0].n, 1);
  assert.equal((await mark(a, [n1]))[0].n, 0, 'already read');
  assert.equal((await sup(`select read_at from public.notification_log where id=$1`, [theirs]))[0].read_at, null);
  assert.equal((await sup(`select read_at from public.notification_log where id=$1`, [failed]))[0].read_at, null);
  assert.equal((await mark(a, null))[0].n, 2);
  const unread = await a.rows(`select id from public.notification_log where read_at is null`);
  assert.equal(unread.length, 0);
  assert.ok((await sup(`select read_at from public.notification_log where id in ($1,$2)`, [n2, n3])).every((r) => r.read_at));
  assert.equal((await sup(`select read_at from public.notification_log where id=$1`, [theirs]))[0].read_at, null);
  await assert.rejects(mark(a, Array.from({ length: 501 }, (_, i) => i + 1)), /invalid_ids/);
  await assert.rejects(asAnon(db, (tx) => tx.query(`select public.mark_notifications_read()`)), SEC);
});

test('queue_notification: a learner without a device gets an inbox-only row (skipped/no_device), no poke', async () => {
  await sup(`delete from vault.decrypted_secrets`);
  await sup(`insert into vault.decrypted_secrets (name, decrypted_secret) values ('trigger_secret_key','k')`);
  await sup(`delete from net._test_requests`);
  const u = await learner('pro');
  const set = uuid();
  await sup(`insert into public.study_sets (id,user_id,course_id,kind,status,title) values ($1,$2,$3,'notes','generating','Cells')`, [set, u.id, u.course]);
  await sup(`update public.study_sets set status='ready' where id=$1`, [set]);
  const rows = await sup(`select status, error, kind from public.notification_log where user_id=$1`, [u.id]);
  assert.deepEqual(rows, [{ status: 'skipped', error: 'no_device', kind: 'study_set_ready' }]);
  assert.equal((await sup(`select count(*)::int c from net._test_requests where url like '%notifications-drain%'`))[0].c, 0);
  // never claimed for sending
  assert.equal((await sup(`select count(*)::int c from public.claim_notifications(100) where user_id=$1`, [u.id]))[0].c, 0);
  // visible in the learner's inbox
  const inbox = await u.rows(`select kind, data from public.notification_log`);
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].data.title, 'Cells');
});

test('notification_log is in the realtime publication', async () => {
  const r = await sup(`select tablename from pg_publication_tables where pubname='supabase_realtime' and tablename='notification_log'`);
  assert.equal(r.length, 1);
});

/* ------------------------------------------------------------------ 5. search_library */

test('search_library: courses, materials, study sets, topics; folded case/accents; ranked; own rows only', async () => {
  const a = await learner('pro');
  const b = await learner('pro');
  const c2 = uuid();
  await sup(`insert into public.courses (id,user_id,name,code,color) values ($1,$2,'Économie politique','ECO 210','amber')`, [c2, a.id]);
  await sup(`insert into public.materials (user_id,course_id,kind,status,title) values ($1,$2,'pdf','ready','Cell biology notes')`, [a.id, a.course]);
  await sup(`insert into public.materials (user_id,course_id,kind,status,title) values ($1,$2,'pdf','uploading','Cell pending upload')`, [a.id, a.course]);
  await sup(`insert into public.study_sets (user_id,course_id,kind,status,title) values ($1,$2,'flashcards','ready','Cells: flashcards')`, [a.id, a.course]);
  await sup(`insert into public.study_sets (user_id,course_id,kind,status,title) values ($1,$2,'quiz','failed','Cell quiz failed')`, [a.id, a.course]);
  await sup(`insert into public.topics (user_id,course_id,name) values ($1,$2,'Cell membrane')`, [a.id, a.course]);
  await sup(`insert into public.topics (user_id,course_id,name) values ($1,$2,'Macroéconomie')`, [a.id, c2]);
  await sup(`insert into public.materials (user_id,course_id,kind,status,title) values ($1,$2,'pdf','ready','Cell secrets of B')`, [b.id, b.course]);

  const search = (u, q, max = null) => u.rows(`select * from public.search_library($1,$2)`, [q, max]);

  const cell = await search(a, 'CELL');
  assert.deepEqual(cell.map((r) => [r.type, r.title]), [
    ['study_set', 'Cells: flashcards'],
    ['material', 'Cell biology notes'],
    ['topic', 'Cell membrane'],
  ]);
  const set = cell[0];
  assert.equal(set.kind, 'flashcards');
  assert.equal(set.course_id, a.course);
  assert.equal(set.course_name, 'Biology 101');
  assert.equal(set.course_color, 'green');
  assert.equal(set.subtitle, 'Biology 101');
  assert.equal(cell[1].kind, 'pdf');
  assert.equal(cell[2].kind, null);

  // accent-insensitive both ways, code match, course subtitle
  const eco = await search(a, 'econ');
  assert.deepEqual(eco.map((r) => [r.type, r.title]), [['course', 'Économie politique'], ['topic', 'Macroéconomie']]);
  assert.equal(eco[0].subtitle, 'ECO 210');
  assert.equal(eco[0].kind, null);
  assert.equal((await search(a, 'ÉCO 2'))[0].title, 'Économie politique');
  const bio = await search(a, 'bio 101');
  assert.equal(bio[0].type, 'course');
  assert.equal(bio[0].subtitle, 'BIO 101 · Fall 2026');

  // exact > prefix > word prefix > substring
  for (const t of ['Membrane', 'Membranes intro', 'The membrane', 'Submembrane']) {
    await sup(`insert into public.topics (user_id,course_id,name) values ($1,$2,$3)`, [a.id, a.course, t]);
  }
  const mem = (await search(a, 'membrane')).map((r) => r.title);
  // word-prefix ties: newest first ('The membrane' was inserted after 'Cell membrane')
  assert.deepEqual(mem, ['Membrane', 'Membranes intro', 'The membrane', 'Cell membrane', 'Submembrane']);

  // LIKE wildcards are literal; short queries and limits
  assert.equal((await search(a, '%%')).length, 0);
  assert.equal((await search(a, '__')).length, 0);
  assert.equal((await search(a, 'c')).length, 0);
  assert.equal((await search(a, '  c  ')).length, 0);
  assert.equal((await search(a, 'cell', 1)).length, 1);
  assert.ok((await search(a, 'e', 999)).length === 0);

  // other learner and anon
  assert.deepEqual((await search(b, 'cell')).map((r) => r.title), ['Cell secrets of B']);
  await assert.rejects(asAnon(db, (tx) => tx.query(`select * from public.search_library('cell')`)), SEC);
});

test('search_library: archived courses and their content rank last', async () => {
  const a = await learner('pro');
  const arch = uuid();
  await sup(`insert into public.courses (id,user_id,name,is_archived) values ($1,$2,'Genetics',true)`, [arch, a.id]);
  await sup(`insert into public.topics (user_id,course_id,name) values ($1,$2,'Genes')`, [a.id, arch]);
  await sup(`insert into public.topics (user_id,course_id,name) values ($1,$2,'Oncogenes')`, [a.id, a.course]);
  const r = await a.rows(`select title from public.search_library('gene')`);
  assert.deepEqual(r.map((x) => x.title), ['Oncogenes', 'Genetics', 'Genes']);
});
