import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, createUser, asUser, asAnon, asService } from './harness.mjs';

test('createDb boots with vector + stubs', async () => {
  const db = await createDb();
  const r = await db.query(
    `select (select count(*)::int from pg_roles where rolname in ('anon','authenticated','service_role')) as roles`,
  );
  assert.equal(r.rows[0].roles, 3);
  await db.exec('create extension if not exists vector');
  const v = await db.query(`select '[1,2,3]'::vector(3) <-> '[1,2,4]'::vector(3) as d`);
  assert.equal(Number(v.rows[0].d), 1);
});

test('RLS is genuinely enforced for authenticated/anon, bypassed by service_role', async () => {
  const db = await createDb({ seed: false, migrations: false });
  const a = await createUser(db, { email: 'a@x.test' });
  const b = await createUser(db, { email: 'b@x.test' });
  await db.exec(`
    create table public.rls_probe (id serial primary key, owner uuid not null, body text);
    alter table public.rls_probe enable row level security;
    create policy own on public.rls_probe for all to authenticated
      using (owner = auth.uid()) with check (owner = auth.uid());
  `);
  await db.query(`insert into public.rls_probe(owner, body) values ($1,'A'),($2,'B')`, [a, b]);

  // The raw connection is a superuser and sees everything; only the role switch enforces RLS.
  assert.equal((await db.query('select count(*)::int c from public.rls_probe')).rows[0].c, 2);

  await asUser(db, a, async (tx) => {
    assert.equal((await tx.query('select current_user u')).rows[0].u, 'authenticated');
    const rows = (await tx.query('select body from public.rls_probe')).rows;
    assert.deepEqual(rows.map((r) => r.body), ['A']);
    await assert.rejects(
      tx.query(`insert into public.rls_probe(owner, body) values ($1,'evil')`, [b]),
      /row-level security/,
    );
  });
  await asUser(db, b, async (tx) => {
    assert.deepEqual((await tx.query('select body from public.rls_probe')).rows.map((r) => r.body), ['B']);
    const u = await tx.query(`update public.rls_probe set body='hacked' where owner=$1`, [a]);
    assert.equal(u.affectedRows, 0);
  });
  await asAnon(db, async (tx) => {
    assert.equal((await tx.query('select * from public.rls_probe')).rows.length, 0);
  });
  await asService(db, async (tx) => {
    assert.equal((await tx.query('select current_user u')).rows[0].u, 'service_role');
    const rows = (await tx.query('select body from public.rls_probe order by id')).rows;
    assert.deepEqual(rows.map((r) => r.body), ['A', 'B']);
  });
  // role is reset after the transaction
  assert.notEqual((await db.query('select current_user u')).rows[0].u, 'authenticated');
});

test('createUser inserts into auth.users; auth.uid/role/jwt reflect claims', async () => {
  const db = await createDb({ seed: false, migrations: false });
  const id = await createUser(db, { email: 'c@x.test', meta: { full_name: 'C' } });
  const n = await db.query('select raw_user_meta_data->>$2 v from auth.users where id=$1', [id, 'full_name']);
  assert.equal(n.rows[0].v, 'C');
  await asUser(db, id, async (tx) => {
    const r = await tx.query(`select auth.uid() uid, auth.role() r, auth.jwt()->>'sub' s`);
    assert.equal(r.rows[0].uid, id);
    assert.equal(r.rows[0].r, 'authenticated');
    assert.equal(r.rows[0].s, id);
  });
});
