// Docker-free Postgres test harness (PGlite + pgvector) that mimics a Supabase project.
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
export const STUBS_PATH = join(here, 'supabase-stubs.sql');
export const MIGRATIONS_DIR = join(here, '..', 'migrations');
export const SEED_PATH = join(here, '..', 'seed.sql');

/** Boot PGlite, apply stubs, migrations (filename order) and optionally seed.sql. */
export async function createDb({ seed = true, migrations = true } = {}) {
  const db = new PGlite({ extensions: { vector } });
  await db.waitReady;
  await db.exec(readFileSync(STUBS_PATH, 'utf8'));
  if (migrations && existsSync(MIGRATIONS_DIR)) {
    const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files) {
      try {
        await db.exec(readFileSync(join(MIGRATIONS_DIR, f), 'utf8'));
      } catch (e) {
        e.message = `migration ${f} failed: ${e.message}`;
        throw e;
      }
    }
  }
  if (seed && existsSync(SEED_PATH)) await db.exec(readFileSync(SEED_PATH, 'utf8'));
  return db;
}

// Runs fn(tx) in a transaction as `role` with JWT claims. tx.query/tx.exec as in PGlite.
async function asRole(db, role, claims, fn) {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${role}`);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [claims.sub ?? '']);
    await tx.query(`select set_config('request.jwt.claim.role', $1, true)`, [claims.role]);
    return fn(tx);
  });
}

export const asUser = (db, userId, fn) =>
  asRole(db, 'authenticated', { sub: userId, role: 'authenticated', aud: 'authenticated' }, fn);
export const asAnon = (db, fn) => asRole(db, 'anon', { role: 'anon' }, fn);
export const asService = (db, fn) => asRole(db, 'service_role', { role: 'service_role' }, fn);

/** Insert into auth.users (fires the profile trigger if migrations define one). Returns the user id. */
export async function createUser(db, { email, meta = {}, id = randomUUID() } = {}) {
  email ??= `${id.slice(0, 8)}@example.test`;
  await db.query(
    `insert into auth.users (id, aud, role, email, raw_user_meta_data, raw_app_meta_data)
     values ($1, 'authenticated', 'authenticated', $2, $3::jsonb, '{"provider":"email"}'::jsonb)`,
    [id, email, JSON.stringify(meta)],
  );
  return id;
}
