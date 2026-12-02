import { randomUUID } from 'node:crypto';
import type { AdminClient } from '../supabase';

/**
 * In-memory stand-in for the Supabase client, enough for worker/route unit tests:
 *   from(table).select/insert/update/upsert/delete + eq/neq/in/is/gt/gte/lt/lte/not-null + order/range/limit
 *   + single/maybeSingle, rpc(name, args) via registered handlers, storage.from(bucket), auth.getClaims.
 * Not a database: no RLS, no triggers, no FKs. Unique keys listed in UNIQUE_KEYS return code 23505.
 * Every write bumps updated_at (strictly increasing) like the DB trigger does.
 */

type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;
interface PgError {
  message: string;
  code: string;
  details?: string;
  hint?: string;
}
interface Result<T = unknown> {
  data: T;
  error: PgError | null;
  count?: number | null;
}

/** Tables with identity bigint ids; everything else gets a uuid. */
const IDENTITY_TABLES = new Set(['material_chunks', 'card_reviews', 'notification_log']);

/** Unique constraints worth emulating (key builder per table). */
const UNIQUE_KEYS: Record<string, ((r: Row) => string)[]> = {
  topics: [(r) => `${r.course_id}|${String(r.name ?? '').toLowerCase()}`],
  material_chunks: [(r) => `${r.material_id}|${r.chunk_index}`],
  quiz_questions: [(r) => `${r.study_set_id}|${r.position}`],
  test_questions: [(r) => `${r.study_set_id}|${r.position}`],
  lesson_parts: [(r) => `${r.study_set_id}|${r.position}`],
  test_answers: [(r) => `${r.attempt_id}|${r.question_id}`],
  podcasts: [(r) => `${r.study_set_id}`],
  // Phase 3
  notification_log: [(r) => `${r.user_id}|${r.kind}|${r.dedupe_key}`],
  billing_subscriptions: [(r) => `${r.provider}|${r.external_id}`],
  study_plans: [(r) => `${r.user_id}`],
  push_tokens: [(r) => `${r.token}`],
};

const PK: Record<string, string> = { podcasts: 'study_set_id', profiles: 'id', study_plans: 'user_id', entitlements: 'user_id' };

export class FakeSupabase {
  readonly tables: Record<string, Row[]> = {};
  readonly rpcHandlers: Record<string, (args: Record<string, unknown>) => unknown> = {};
  readonly storage = new FakeStorage();
  /** Every write, for assertions: { table, op, rows }. */
  readonly writes: { table: string; op: 'insert' | 'update' | 'upsert' | 'delete'; rows: Row[] }[] = [];
  /** JWT -> claims for auth.getClaims (tests register valid tokens). */
  readonly tokens = new Map<string, { sub: string; role: string }>();
  private seq = 0;
  /** Starts at the real time so staleness checks against `new Date()` behave like production. */
  private clock = Date.now();

  readonly auth = {
    getClaims: async (jwt?: string) => {
      const claims = jwt ? this.tokens.get(jwt) : undefined;
      return claims
        ? { data: { claims, header: {}, signature: new Uint8Array() }, error: null }
        : { data: null, error: { message: 'invalid JWT', name: 'AuthInvalidJwtError', status: 401 } };
    },
  };

  /** Next timestamp, strictly increasing (ISO string). */
  tick(): string {
    this.clock += 1;
    return new Date(this.clock).toISOString();
  }

  table(name: string): Row[] {
    return (this.tables[name] ??= []);
  }

  /** Insert rows directly (fills id / timestamps like the DB defaults). Returns the stored rows. */
  seed(name: string, rows: Row | Row[]): Row[] {
    return (Array.isArray(rows) ? rows : [rows]).map((r) => this.withDefaults(name, r)).map((r) => {
      this.table(name).push(r);
      return r;
    });
  }

  rows(name: string): Row[] {
    return this.table(name);
  }

  from(name: string): QueryBuilder {
    return new QueryBuilder(this, name);
  }

  /** Register an RPC handler. Throw `{ message, code }`-shaped errors to simulate RAISE. */
  onRpc(name: string, handler: (args: Record<string, unknown>) => unknown): void {
    this.rpcHandlers[name] = handler;
  }

  rpc(name: string, args: Record<string, unknown> = {}): PromiseLike<Result> {
    const run = async (): Promise<Result> => {
      const handler = this.rpcHandlers[name];
      if (!handler) return { data: null, error: { message: `rpc ${name} not registered in FakeSupabase`, code: 'PGRST202' } };
      try {
        return { data: (await handler(args)) ?? null, error: null };
      } catch (e) {
        const err = e as Partial<PgError> & { message?: string };
        return { data: null, error: { message: err.message ?? String(e), code: err.code ?? 'P0001', details: err.details, hint: err.hint } };
      }
    };
    return run();
  }

  /** The fake typed as the real admin client. */
  asClient(): AdminClient {
    return this as unknown as AdminClient;
  }

  withDefaults(name: string, row: Row): Row {
    const now = this.tick();
    const out: Row = { ...row };
    const pk = PK[name] ?? 'id';
    if (out[pk] === undefined) out[pk] = IDENTITY_TABLES.has(name) ? ++this.seq : randomUUID();
    if (out.created_at === undefined) out.created_at = now;
    if (out.updated_at === undefined) out.updated_at = now;
    return out;
  }

  uniqueViolation(name: string, candidate: Row, ignore?: Row): PgError | null {
    for (const key of UNIQUE_KEYS[name] ?? []) {
      const k = key(candidate);
      if (this.table(name).some((r) => r !== ignore && key(r) === k)) {
        return { message: `duplicate key value violates unique constraint on ${name}`, code: '23505' };
      }
    }
    return null;
  }
}

type Op = 'select' | 'insert' | 'update' | 'upsert' | 'delete';

class QueryBuilder implements PromiseLike<Result> {
  private op: Op = 'select';
  private filters: Filter[] = [];
  private payload: Row[] = [];
  private patch: Row = {};
  private returning = false;
  private columns = '*';
  private orders: { col: string; asc: boolean }[] = [];
  private from_?: number;
  private to_?: number;
  private mode: 'many' | 'single' | 'maybe' = 'many';
  private onConflict?: string;
  private ignoreDuplicates = false;
  private countMode: string | undefined;

  constructor(
    private readonly db: FakeSupabase,
    private readonly name: string,
  ) {}

  select(columns = '*', opts?: { count?: string; head?: boolean }): this {
    if (this.op === 'select') this.columns = columns;
    else this.returning = true;
    if (opts?.count) this.countMode = opts.count;
    return this;
  }
  insert(rows: Row | Row[]): this {
    this.op = 'insert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }): this {
    this.op = 'upsert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.onConflict = opts?.onConflict;
    this.ignoreDuplicates = opts?.ignoreDuplicates ?? false;
    return this;
  }
  update(patch: Row): this {
    this.op = 'update';
    this.patch = patch;
    return this;
  }
  delete(): this {
    this.op = 'delete';
    return this;
  }

  eq(col: string, value: unknown): this {
    this.filters.push((r) => same(r[col], value));
    return this;
  }
  neq(col: string, value: unknown): this {
    this.filters.push((r) => !same(r[col], value));
    return this;
  }
  in(col: string, values: readonly unknown[]): this {
    this.filters.push((r) => values.some((v) => same(r[col], v)));
    return this;
  }
  is(col: string, value: null | boolean): this {
    this.filters.push((r) => (value === null ? r[col] === null || r[col] === undefined : r[col] === value));
    return this;
  }
  not(col: string, operator: string, value: unknown): this {
    if (operator === 'is' && value === null) this.filters.push((r) => r[col] !== null && r[col] !== undefined);
    else this.filters.push((r) => !same(r[col], value));
    return this;
  }
  gt(col: string, v: unknown): this {
    this.filters.push((r) => cmp(r[col], v) > 0);
    return this;
  }
  gte(col: string, v: unknown): this {
    this.filters.push((r) => cmp(r[col], v) >= 0);
    return this;
  }
  lt(col: string, v: unknown): this {
    this.filters.push((r) => cmp(r[col], v) < 0);
    return this;
  }
  lte(col: string, v: unknown): this {
    this.filters.push((r) => cmp(r[col], v) <= 0);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }): this {
    this.orders.push({ col, asc: opts?.ascending ?? true });
    return this;
  }
  limit(n: number): this {
    this.from_ = this.from_ ?? 0;
    this.to_ = this.from_ + n - 1;
    return this;
  }
  range(from: number, to: number): this {
    this.from_ = from;
    this.to_ = to;
    return this;
  }
  single(): this {
    this.mode = 'single';
    return this;
  }
  maybeSingle(): this {
    this.mode = 'maybe';
    return this;
  }

  then<A = Result, B = never>(onfulfilled?: ((value: Result) => A | PromiseLike<A>) | null, onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve()
      .then(() => this.execute())
      .then(onfulfilled, onrejected);
  }

  private matches(): Row[] {
    return this.db.table(this.name).filter((r) => this.filters.every((f) => f(r)));
  }

  private execute(): Result {
    const table = this.db.table(this.name);
    let rows: Row[];
    switch (this.op) {
      case 'select':
        rows = this.matches();
        break;
      case 'insert': {
        rows = [];
        for (const p of this.payload) {
          const row = this.db.withDefaults(this.name, p);
          const dup = this.db.uniqueViolation(this.name, row);
          if (dup) return { data: null, error: dup };
          table.push(row);
          rows.push(row);
        }
        this.db.writes.push({ table: this.name, op: 'insert', rows: rows.map((r) => ({ ...r })) });
        break;
      }
      case 'upsert': {
        rows = [];
        const keys = (this.onConflict ?? PK[this.name] ?? 'id').split(',').map((s) => s.trim());
        for (const p of this.payload) {
          const existing = table.find((r) => keys.every((k) => p[k] !== undefined && same(r[k], p[k])));
          if (existing) {
            if (this.ignoreDuplicates) continue;
            Object.assign(existing, p, { updated_at: this.db.tick() });
            rows.push(existing);
          } else {
            const row = this.db.withDefaults(this.name, p);
            table.push(row);
            rows.push(row);
          }
        }
        this.db.writes.push({ table: this.name, op: 'upsert', rows: rows.map((r) => ({ ...r })) });
        break;
      }
      case 'update': {
        rows = this.matches();
        for (const r of rows) {
          const next = { ...r, ...this.patch };
          const dup = this.db.uniqueViolation(this.name, next, r);
          if (dup) return { data: null, error: dup };
        }
        for (const r of rows) Object.assign(r, this.patch, { updated_at: this.db.tick() });
        this.db.writes.push({ table: this.name, op: 'update', rows: rows.map((r) => ({ ...r })) });
        break;
      }
      case 'delete': {
        rows = this.matches();
        this.db.tables[this.name] = table.filter((r) => !rows.includes(r));
        this.db.writes.push({ table: this.name, op: 'delete', rows: rows.map((r) => ({ ...r })) });
        break;
      }
    }

    const count = this.countMode ? rows.length : null;
    if (this.op !== 'select' && !this.returning) return { data: null, error: null, count };

    for (const o of [...this.orders].reverse()) rows = [...rows].sort((a, b) => cmp(a[o.col], b[o.col]) * (o.asc ? 1 : -1));
    if (this.from_ !== undefined) rows = rows.slice(this.from_, (this.to_ ?? rows.length - 1) + 1);
    const projected = rows.map((r) => project(r, this.columns));

    if (this.mode === 'single') {
      if (projected.length !== 1) {
        return { data: null, error: { message: `expected 1 row, got ${projected.length}`, code: 'PGRST116' }, count };
      }
      return { data: projected[0], error: null, count };
    }
    if (this.mode === 'maybe') {
      if (projected.length > 1) return { data: null, error: { message: 'multiple rows', code: 'PGRST116' }, count };
      return { data: projected[0] ?? null, error: null, count };
    }
    return { data: projected, error: null, count };
  }
}

function project(row: Row, columns: string): Row {
  if (columns.trim() === '*' || columns.includes('(')) return { ...row };
  const out: Row = {};
  for (const c of columns.split(',').map((s) => s.trim()).filter(Boolean)) out[c] = row[c];
  return out;
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return String(a) === String(b);
}

function cmp(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a) < String(b) ? -1 : 1;
}

/* ------------------------------------------------------------------ storage */

interface StoredObject {
  data: Buffer;
  contentType: string;
}

export class FakeStorage {
  readonly buckets = new Map<string, Map<string, StoredObject>>();

  bucket(name: string): Map<string, StoredObject> {
    let b = this.buckets.get(name);
    if (!b) {
      b = new Map();
      this.buckets.set(name, b);
    }
    return b;
  }

  /** Put an object directly (test setup). */
  put(bucket: string, path: string, data: Buffer | string, contentType = 'application/octet-stream'): void {
    this.bucket(bucket).set(path, { data: Buffer.isBuffer(data) ? data : Buffer.from(data), contentType });
  }

  get(bucket: string, path: string): StoredObject | undefined {
    return this.bucket(bucket).get(path);
  }

  from(bucketName: string) {
    const b = this.bucket(bucketName);
    const notFound = (path: string) => ({ message: `Object not found: ${path}`, statusCode: '404' });
    return {
      upload: async (path: string, body: Buffer | Uint8Array | Blob, opts?: { contentType?: string; upsert?: boolean }) => {
        if (b.has(path) && !opts?.upsert) return { data: null, error: { message: 'The resource already exists', statusCode: '409' } };
        const data = body instanceof Blob ? Buffer.from(await body.arrayBuffer()) : Buffer.from(body);
        b.set(path, { data, contentType: opts?.contentType ?? 'application/octet-stream' });
        return { data: { path, id: randomUUID(), fullPath: `${bucketName}/${path}` }, error: null };
      },
      download: async (path: string) => {
        const obj = b.get(path);
        if (!obj) return { data: null, error: notFound(path) };
        return { data: new Blob([new Uint8Array(obj.data)], { type: obj.contentType }), error: null };
      },
      createSignedUrl: async (path: string, expiresIn: number) => {
        if (!b.has(path)) return { data: null, error: notFound(path) };
        return { data: { signedUrl: `https://fake.supabase.test/storage/v1/object/sign/${bucketName}/${path}?token=test&expires=${expiresIn}` }, error: null };
      },
      list: async (folder: string, _opts?: { limit?: number }) => {
        const prefix = folder.endsWith('/') ? folder : `${folder}/`;
        const names = [...b.keys()].filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'));
        return { data: names.map((k) => ({ name: k.slice(prefix.length), id: k, metadata: { size: b.get(k)?.data.length ?? 0 } })), error: null };
      },
      remove: async (paths: string[]) => {
        for (const p of paths) b.delete(p);
        return { data: paths.map((name) => ({ name })), error: null };
      },
    };
  }
}
