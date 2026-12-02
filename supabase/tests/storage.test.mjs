// storage.objects policies for the materials, podcast-audio and avatars buckets (docs/database.md section 7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { createDb, createUser, asUser, asAnon, asService } from './harness.mjs';

const db = await createDb({ seed: false });
const SEC = /row-level security|permission denied|violates/i;

const A = await createUser(db, { email: 'sa@x.test' });
const B = await createUser(db, { email: 'sb@x.test' });
for (const u of [A, B]) {
  await db.query(`update public.entitlements set plan='pro', store='promotional' where user_id=$1`, [u]);
}
const asA = (fn) => asUser(db, A, fn);
const asB = (fn) => asUser(db, B, fn);
const anon = (fn) => asAnon(db, fn);
const service = (fn) => asService(db, fn);

const sql = (who, text, params = []) => who((tx) => tx.query(text, params));
const sup = async (text, params = []) => (await db.query(text, params)).rows;
const insertObj = (who, bucket, name, extra = '{}') =>
  sql(who, `insert into storage.objects (bucket_id, name, owner, metadata) values ($1,$2,$3,$4::jsonb)`, [bucket, name, null, extra]);

async function noEffect(who, text, params = []) {
  let r;
  try {
    r = await sql(who, text, params);
  } catch (e) {
    assert.match(e.message, SEC);
    return;
  }
  assert.equal(r.affectedRows ?? r.rows.length, 0, `statement had an effect: ${text}`);
}
const exists = async (bucket, name) =>
  (await sup(`select 1 from storage.objects where bucket_id=$1 and name=$2`, [bucket, name])).length === 1;

// fixtures: courses and materials (superuser)
const course = { A: uuid(), B: uuid() };
await db.query(`insert into public.courses (id,user_id,name) values ($1,$2,'a'),($3,$4,'b')`, [course.A, A, course.B, B]);
const mat = { A: uuid(), AReady: uuid(), B: uuid(), BReady: uuid() };
await db.query(
  `insert into public.materials (id,user_id,course_id,kind,status,title,storage_path) values
   ($1,$2,$3,'pdf','uploading','a pending',$9), ($4,$2,$3,'pdf','ready','a ready',null),
   ($5,$6,$7,'pdf','uploading','b pending',$10), ($8,$6,$7,'pdf','ready','b ready',null)`,
  [mat.A, A, course.A, mat.AReady, mat.B, B, course.B, mat.BReady, `${A}/${mat.A}/lecture.pdf`, `${B}/${mat.B}/b-secret.pdf`]);

// ---------------------------------------------------------------- buckets
test('buckets are private with the documented size limits and mime allow-lists', async () => {
  const b = Object.fromEntries((await sup(`select * from storage.buckets`)).map((x) => [x.id, x]));
  assert.deepEqual(Object.keys(b).sort(), ['avatars', 'materials', 'podcast-audio']);
  for (const x of Object.values(b)) assert.equal(x.public, false);
  assert.equal(Number(b.materials.file_size_limit), 500 * 1024 * 1024);
  assert.equal(Number(b['podcast-audio'].file_size_limit), 100 * 1024 * 1024);
  assert.equal(Number(b.avatars.file_size_limit), 5 * 1024 * 1024);
  assert.ok(b.materials.allowed_mime_types.includes('application/pdf'));
  assert.ok(!b.materials.allowed_mime_types.some((m) => m.includes('html') || m.includes('javascript')));
  assert.deepEqual([...b['podcast-audio'].allowed_mime_types].sort(), ['audio/aac', 'audio/mp4', 'audio/mpeg']);
});

test('clients cannot read or alter buckets', async () => {
  assert.equal((await sql(asA, `select * from storage.buckets`)).rows.length, 0);
  await noEffect(asA, `update storage.buckets set public = true`);
  await noEffect(asA, `update storage.buckets set file_size_limit = null`);
  await noEffect(asA, `delete from storage.buckets`);
  await assert.rejects(sql(asA, `insert into storage.buckets (id,name,public) values ('evil','evil',true)`), SEC);
  await assert.rejects(sql(anon, `insert into storage.buckets (id,name,public) values ('evil','evil',true)`), SEC);
  assert.equal((await sup(`select count(*)::int c from storage.buckets`))[0].c, 3);
});

// ---------------------------------------------------------------- materials
test('materials: A can upload into own folder for own pending material', async () => {
  const name = `${A}/${mat.A}/lecture.pdf`;
  await insertObj(asA, 'materials', name);
  assert.ok(await exists('materials', name));
  // one object per material: nothing else may be written into the folder (storage-cost abuse)
  for (const extra of [`${A}/${mat.A}/scan-2.jpg`, `${A}/${mat.A}/pages/scan-3.jpg`, `${A}/${mat.A}/x0.mp4`, `${A}/${mat.A}/page-2`]) {
    await assert.rejects(insertObj(asA, 'materials', extra), SEC, extra);
  }
});

test('materials: photo scans may add numbered page files up to page-30; other kinds may not', async () => {
  const [img] = (await sql(asA, `select * from public.create_material($1,'image','Scan')`, [course.A])).rows;
  await insertObj(asA, 'materials', img.storage_path);
  await insertObj(asA, 'materials', `${A}/${img.id}/page-2`);
  await insertObj(asA, 'materials', `${A}/${img.id}/page-30`);
  for (const bad of [`${A}/${img.id}/page-31`, `${A}/${img.id}/page-1x`, `${A}/${img.id}/page-02`, `${A}/${img.id}/x.jpg`]) {
    await assert.rejects(insertObj(asA, 'materials', bad), SEC, bad);
  }
});

test('materials: unfinished uploads stop accepting objects after 24 hours', async () => {
  const [m] = (await sql(asA, `select * from public.create_material($1,'pdf','Stale')`, [course.A])).rows;
  await sup(`update public.materials set created_at = now() - interval '25 hours' where id=$1`, [m.id]);
  await assert.rejects(insertObj(asA, 'materials', m.storage_path), SEC);
});

test('materials: uploads outside the caller own pending material are denied', async () => {
  const bad = [
    `${B}/${mat.B}/x.pdf`,                      // B's folder and material
    `${B}/${mat.A}/x.pdf`,                      // B's folder, A's material
    `${A}/${mat.B}/x.pdf`,                      // A's folder, B's pending material
    `${A}/${uuid()}/x.pdf`,                     // unknown material
    `${A}/${mat.AReady}/x.pdf`,                 // own material no longer uploading
    `${A}/${mat.BReady}/x.pdf`,
    `${A}x/${mat.A}/x.pdf`,                     // folder name is a prefix-lookalike
    `${A.toUpperCase()}/${mat.A}/x.pdf`.replace(A.toUpperCase(), `${A}-evil`),
    `x.pdf`,                                    // no folder
    `${A}/x.pdf`,                               // no material folder
    `/${A}/${mat.A}/x.pdf`,                     // leading slash
    `${mat.A}/${A}/x.pdf`,                      // swapped segments
  ];
  for (const name of bad) {
    await assert.rejects(insertObj(asA, 'materials', name), SEC, name);
    assert.equal(await exists('materials', name), false, `object created: ${name}`);
  }
  await assert.rejects(insertObj(anon, 'materials', `${A}/${mat.A}/anon.pdf`), SEC);
});

test('materials: once a material leaves "uploading" the client cannot add more files', async () => {
  const [m] = (await sql(asA, `select * from public.create_material($1,'pdf','Flow')`, [course.A])).rows;
  const name = m.storage_path;
  await insertObj(asA, 'materials', name, '{"size":10,"mimetype":"application/pdf"}');
  await sql(asA, `select public.finish_material_upload($1,$2)`, [m.id, name]);
  assert.equal((await sup(`select status from public.materials where id=$1`, [m.id]))[0].status, 'uploaded');
  await assert.rejects(insertObj(asA, 'materials', `${A}/${m.id}/second.pdf`), SEC);
  // service role (workers) can still write anywhere
  await service((tx) => tx.query(`insert into storage.objects (bucket_id,name,metadata) values ('materials',$1,'{}')`, [`${A}/${m.id}/worker.txt`]));
});

test('materials: owner reads and deletes own files; B files are invisible and undeletable', async () => {
  const own = `${A}/${mat.A}/lecture.pdf`;
  const theirs = `${B}/${mat.B}/b-secret.pdf`;
  await service((tx) => tx.query(`insert into storage.objects (bucket_id,name,metadata) values ('materials',$1,'{}')`, [theirs]));
  assert.deepEqual((await sql(asA, `select name from storage.objects where bucket_id='materials' and name = $1`, [own])).rows.length, 1);
  assert.equal((await sql(asA, `select name from storage.objects where name=$1`, [theirs])).rows.length, 0);
  assert.equal((await sql(asA, `select name from storage.objects where name like $1`, [`${B}/%`])).rows.length, 0);
  assert.equal((await sql(asB, `select name from storage.objects where name = $1`, [theirs])).rows.length, 1);
  assert.equal((await sql(asB, `select name from storage.objects where name = $1`, [own])).rows.length, 0);
  // every row A can see is in A's folder
  const all = (await sql(asA, `select name from storage.objects`)).rows;
  assert.ok(all.length > 0 && all.every((r) => r.name.startsWith(`${A}/`)));
  assert.equal((await sql(anon, `select * from storage.objects`)).rows.length, 0);
  // delete
  await noEffect(asA, `delete from storage.objects where name=$1`, [theirs]);
  await noEffect(anon, `delete from storage.objects where name=$1`, [theirs]);
  assert.ok(await exists('materials', theirs));
  const scan = `${A}/${mat.A}/scan-2.jpg`;
  await service((tx) => tx.query(`insert into storage.objects (bucket_id,name,metadata) values ('materials',$1,'{}')`, [scan]));
  assert.equal((await sql(asA, `delete from storage.objects where bucket_id='materials' and name=$1`, [scan])).affectedRows, 1);
  assert.equal(await exists('materials', scan), false);
});

test('materials: files are immutable for clients (no update policy; cannot rename into another folder)', async () => {
  const own = `${A}/${mat.A}/lecture.pdf`;
  await noEffect(asA, `update storage.objects set name=$2 where bucket_id='materials' and name=$1`, [own, `${A}/${mat.A}/renamed.pdf`]);
  await noEffect(asA, `update storage.objects set name=$2 where bucket_id='materials' and name=$1`, [own, `${B}/${mat.B}/stolen.pdf`]);
  await noEffect(asA, `update storage.objects set metadata='{"size":1}'::jsonb where bucket_id='materials' and name=$1`, [own]);
  await noEffect(asA, `update storage.objects set bucket_id='avatars' where bucket_id='materials' and name=$1`, [own]);
  assert.ok(await exists('materials', own));
  // upsert onto an existing object is blocked
  await assert.rejects(insertObj(asA, 'materials', own), /duplicate key|row-level|permission/i);
});

// ---------------------------------------------------------------- podcast-audio
test('podcast-audio: not client-writable; owner may read own episodes only; service role writes', async () => {
  const ownPath = `${A}/${uuid()}.mp3`;
  const bPath = `${B}/${uuid()}.mp3`;
  for (const p of [ownPath, bPath, `${A}/${mat.A}/x.mp3`]) {
    await assert.rejects(insertObj(asA, 'podcast-audio', p), SEC, p);
  }
  await assert.rejects(insertObj(anon, 'podcast-audio', ownPath), SEC);
  await service(async (tx) => {
    await tx.query(`insert into storage.objects (bucket_id,name,metadata) values ('podcast-audio',$1,'{}'),('podcast-audio',$2,'{}')`, [ownPath, bPath]);
  });
  assert.equal((await sql(asA, `select 1 from storage.objects where bucket_id='podcast-audio' and name=$1`, [ownPath])).rows.length, 1);
  assert.equal((await sql(asA, `select 1 from storage.objects where bucket_id='podcast-audio' and name=$1`, [bPath])).rows.length, 0);
  assert.equal((await sql(asB, `select 1 from storage.objects where bucket_id='podcast-audio' and name=$1`, [ownPath])).rows.length, 0);
  assert.equal((await sql(anon, `select 1 from storage.objects where bucket_id='podcast-audio'`)).rows.length, 0);
  // owner cannot delete or replace their own episode, nor anyone else's
  for (const p of [ownPath, bPath]) {
    await noEffect(asA, `delete from storage.objects where bucket_id='podcast-audio' and name=$1`, [p]);
    await noEffect(asA, `update storage.objects set metadata='{"x":1}'::jsonb where bucket_id='podcast-audio' and name=$1`, [p]);
    assert.ok(await exists('podcast-audio', p));
  }
  await noEffect(asB, `delete from storage.objects where bucket_id='podcast-audio' and name=$1`, [ownPath]);
  assert.ok(await exists('podcast-audio', ownPath));
});

// ---------------------------------------------------------------- avatars
test('avatars: owner uploads, reads, replaces and deletes in own folder only', async () => {
  const own = `${A}/avatar.png`;
  const theirs = `${B}/avatar.png`;
  await insertObj(asA, 'avatars', own);
  await assert.rejects(insertObj(asA, 'avatars', theirs), SEC);
  await assert.rejects(insertObj(asA, 'avatars', `${B}/other.png`), SEC);
  await assert.rejects(insertObj(asA, 'avatars', `avatar.png`), SEC);
  await assert.rejects(insertObj(anon, 'avatars', `${A}/anon.png`), SEC);
  await insertObj(asB, 'avatars', theirs);
  assert.equal((await sql(asA, `select 1 from storage.objects where bucket_id='avatars' and name=$1`, [own])).rows.length, 1);
  assert.equal((await sql(asA, `select 1 from storage.objects where bucket_id='avatars' and name=$1`, [theirs])).rows.length, 0);
  assert.equal((await sql(anon, `select 1 from storage.objects where bucket_id='avatars'`)).rows.length, 0);

  // replace: own object yes; moving it into B's folder no; touching B's object no
  assert.equal((await sql(asA, `update storage.objects set metadata='{"v":2}'::jsonb where bucket_id='avatars' and name=$1`, [own])).affectedRows, 1);
  await assert.rejects(sql(asA, `update storage.objects set name=$2 where bucket_id='avatars' and name=$1`, [own, `${B}/avatar-hijack.png`]), SEC);
  await noEffect(asA, `update storage.objects set metadata='{"v":9}'::jsonb where bucket_id='avatars' and name=$1`, [theirs]);
  await noEffect(asA, `update storage.objects set name=$2 where bucket_id='avatars' and name=$1`, [theirs, `${A}/taken.png`]);
  await noEffect(anon, `update storage.objects set metadata='{"v":9}'::jsonb where bucket_id='avatars'`);
  assert.deepEqual((await sup(`select metadata from storage.objects where bucket_id='avatars' and name=$1`, [theirs]))[0].metadata, {});

  // delete
  await noEffect(asA, `delete from storage.objects where bucket_id='avatars' and name=$1`, [theirs]);
  await noEffect(anon, `delete from storage.objects where bucket_id='avatars' and name=$1`, [theirs]);
  assert.ok(await exists('avatars', theirs));
  assert.equal((await sql(asA, `delete from storage.objects where bucket_id='avatars' and name=$1`, [own])).affectedRows, 1);
});

// ---------------------------------------------------------------- cross-bucket / misc
test('policies do not leak across buckets or to unknown buckets', async () => {
  // A cannot use the avatars upload policy to write into other buckets, nor invent a bucket
  await assert.rejects(insertObj(asA, 'does-not-exist', `${A}/x`), /violates foreign key|row-level|permission/i);
  await assert.rejects(insertObj(asA, 'podcast-audio', `${A}/avatar.png`), SEC);
  // an object in avatars is not readable through the materials policy and vice versa
  await sup(`insert into storage.objects (bucket_id,name,metadata) values ('avatars',$1,'{}') on conflict do nothing`, [`${B}/probe.png`]);
  assert.equal((await sql(asA, `select 1 from storage.objects where name=$1`, [`${B}/probe.png`])).rows.length, 0);
  // service_role sees everything in all buckets
  const seen = (await service((tx) => tx.query(`select distinct bucket_id from storage.objects`))).rows.map((r) => r.bucket_id).sort();
  assert.deepEqual(seen, ['avatars', 'materials', 'podcast-audio']);
});

test('finish_material_upload cannot be pointed at another user object, and B cannot finish A material', async () => {
  const [m] = (await sql(asA, `select * from public.create_material($1,'pdf','Cross')`, [course.A])).rows;
  const aPath = m.storage_path;
  await insertObj(asA, 'materials', aPath, '{"size":5,"mimetype":"application/pdf"}');
  await assert.rejects(sql(asB, `select public.finish_material_upload($1,$2)`, [m.id, aPath]), /material_not_found/);
  assert.equal((await sup(`select status from public.materials where id=$1`, [m.id]))[0].status, 'uploading');
  const [bm] = (await sql(asB, `select * from public.create_material($1,'pdf','B own')`, [course.B])).rows;
  await assert.rejects(sql(asB, `select public.finish_material_upload($1,$2)`, [bm.id, aPath]), /invalid_path/);
});
