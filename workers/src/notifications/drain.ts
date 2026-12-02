import type { Database, Json, NotificationDataByKind, NotificationKind } from '@stoodley/core';
import { NOTIFICATION_KINDS } from '@stoodley/core';
import { isDeviceNotRegistered, type PushMessage, type PushSender, type PushTicket } from '../lib/push';
import type { AdminClient } from '../lib/supabase';
import { renderNotification } from './messages';

/**
 * Drain the push outbox (docs/product-logic.md 7.3): claim pending rows, send one Expo message per device token,
 * record the outcome per row. A failure on one row never aborts the others.
 */

export interface DrainDeps {
  db: AdminClient;
  push: PushSender;
}

export interface DrainResult {
  claimed: number;
  sent: number;
  skipped: number;
  failed: number;
  /** Put back to `pending` after a transport failure (the claim retries up to 3 attempts). */
  retried: number;
  tokensDeleted: number;
}

interface OutboxRow {
  id: number;
  user_id: string;
  kind: string;
  dedupe_key: string;
  data: Json;
  quiet: boolean;
  attempts: number;
}

interface TokenRow {
  user_id: string;
  token: string;
}

type LogUpdate = Database['public']['Tables']['notification_log']['Update'];

const MAX_ATTEMPTS = 3;
const isKind = (k: string): k is NotificationKind => (NOTIFICATION_KINDS as readonly string[]).includes(k);

/** Devices per learner a notification fans out to (register_push_token keeps at most 8 rows; this is a second guard). */
const MAX_TOKENS_PER_USER = 5;
/** Users per token query (keeps each result well under PostgREST's 1000-row cap) and tokens per delete. */
const TOKEN_QUERY_USERS = 100;
const DELETE_CHUNK = 100;
const MARK_CONCURRENCY = 25;
const DEFAULT_BUDGET_MS = 60_000;

/**
 * Claim, send and mark in a loop until the outbox is empty or the time budget is used up, so one run can clear
 * a burst (daily reminders cluster at popular local times).
 */
export async function drainNotifications(
  deps: DrainDeps,
  opts: { limit?: number; budgetMs?: number; now?: () => number } = {},
): Promise<DrainResult> {
  const total: DrainResult = { claimed: 0, sent: 0, skipped: 0, failed: 0, retried: 0, tokensDeleted: 0 };
  const limit = opts.limit ?? 500;
  const now = opts.now ?? Date.now;
  const deadline = now() + (opts.budgetMs ?? DEFAULT_BUDGET_MS);
  for (;;) {
    const r = await drainBatch(deps, limit);
    for (const k of Object.keys(total) as (keyof DrainResult)[]) total[k] += r[k];
    // a short batch means the outbox is empty; retried rows are put back and must wait for the next run
    if (r.claimed < limit || r.retried > 0 || now() >= deadline) break;
  }
  return total;
}

async function drainBatch(deps: DrainDeps, limit: number): Promise<DrainResult> {
  const { db, push } = deps;
  const result: DrainResult = { claimed: 0, sent: 0, skipped: 0, failed: 0, retried: 0, tokensDeleted: 0 };

  const claim = await db.rpc('claim_notifications', { p_limit: limit });
  if (claim.error) throw new Error(`claim_notifications failed: ${claim.error.message}`);
  const rows = (claim.data ?? []) as unknown as OutboxRow[];
  result.claimed = rows.length;
  if (rows.length === 0) return result;

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const allTokens: TokenRow[] = [];
  for (let i = 0; i < userIds.length; i += TOKEN_QUERY_USERS) {
    const tokenRes = await db
      .from('push_tokens')
      .select('user_id, token')
      .in('user_id', userIds.slice(i, i + TOKEN_QUERY_USERS))
      .in('platform', ['ios', 'android'])
      .order('last_seen_at', { ascending: false });
    if (tokenRes.error) throw new Error(`push_tokens load failed: ${tokenRes.error.message}`);
    allTokens.push(...((tokenRes.data ?? []) as unknown as TokenRow[]));
  }

  const badTokens = new Set<string>();
  const tokensByUser = new Map<string, string[]>();
  for (const t of allTokens) {
    if (!push.isPushToken(t.token)) {
      badTokens.add(t.token);
      continue;
    }
    const list = tokensByUser.get(t.user_id) ?? [];
    if (list.length >= MAX_TOKENS_PER_USER) continue;   // newest first: older devices are skipped
    list.push(t.token);
    tokensByUser.set(t.user_id, list);
  }

  /** Queue one row update; flushed in bulk (identical patches share one UPDATE ... IN) and never throws. */
  const pendingMarks: { id: number; patch: LogUpdate }[] = [];
  const mark = async (id: number, patch: LogUpdate) => {
    pendingMarks.push({ id, patch });
  };
  const flushMarks = async () => {
    const groups = new Map<string, { ids: number[]; patch: LogUpdate }>();
    const singles: { id: number; patch: LogUpdate }[] = [];
    for (const m of pendingMarks) {
      if ('tickets' in m.patch) {
        singles.push(m);
        continue;
      }
      const key = JSON.stringify(m.patch);
      const g = groups.get(key) ?? { ids: [], patch: m.patch };
      g.ids.push(m.id);
      groups.set(key, g);
    }
    const jobs: (() => Promise<unknown>)[] = [];
    for (const g of groups.values()) {
      for (let i = 0; i < g.ids.length; i += DELETE_CHUNK) {
        const ids = g.ids.slice(i, i + DELETE_CHUNK);
        jobs.push(async () => db.from('notification_log').update(g.patch).in('id', ids));
      }
    }
    for (const m of singles) jobs.push(async () => db.from('notification_log').update(m.patch).eq('id', m.id));
    for (let i = 0; i < jobs.length; i += MARK_CONCURRENCY) {
      await Promise.all(
        jobs.slice(i, i + MARK_CONCURRENCY).map((j) =>
          j().catch(() => {
            // the stuck-'sending' recovery in claim_notifications picks the rows up again
          }),
        ),
      );
    }
  };

  // Render + build one message per token, remembering which row each message belongs to.
  const messages: PushMessage[] = [];
  const owners: { row: OutboxRow; token: string }[] = [];
  for (const row of rows) {
    if (!isKind(row.kind)) {
      result.failed++;
      await mark(row.id, { status: 'failed', error: 'unknown_kind' });
      continue;
    }
    const tokens = tokensByUser.get(row.user_id) ?? [];
    if (tokens.length === 0) {
      result.skipped++;
      await mark(row.id, { status: 'skipped', error: 'no_device' });
      continue;
    }
    let rendered;
    try {
      rendered = renderNotification(row.kind, row.data as unknown as NotificationDataByKind[typeof row.kind], {
        quiet: row.quiet,
        dedupeKey: row.dedupe_key,
      });
    } catch (err) {
      result.failed++;
      await mark(row.id, { status: 'failed', error: `render: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) });
      continue;
    }
    for (const token of tokens) {
      messages.push({ ...rendered, to: token, data: rendered.data as unknown as Record<string, unknown> });
      owners.push({ row, token });
    }
  }

  let tickets: PushTicket[] = [];
  let sendError: string | null = null;
  if (messages.length > 0) {
    try {
      tickets = await push.send(messages);
    } catch (err) {
      sendError = err instanceof Error ? err.message : String(err);
    }
  }

  // Group tickets per row.
  const perRow = new Map<number, { row: OutboxRow; tickets: { token: string; ticket: PushTicket }[] }>();
  owners.forEach((o, i) => {
    const ticket: PushTicket = sendError
      ? { status: 'error', message: sendError, error: 'TransportError' }
      : (tickets[i] ?? { status: 'error', message: 'no ticket returned', error: 'TransportError' });
    const entry = perRow.get(o.row.id) ?? { row: o.row, tickets: [] };
    entry.tickets.push({ token: o.token, ticket });
    perRow.set(o.row.id, entry);
  });

  const gone = new Set<string>(badTokens);
  for (const { row, tickets: rt } of perRow.values()) {
    for (const t of rt) if (isDeviceNotRegistered(t.ticket)) gone.add(t.token);

    const ok = rt.filter((t): t is { token: string; ticket: Extract<PushTicket, { status: 'ok' }> } => t.ticket.status === 'ok');
    if (ok.length > 0) {
      result.sent++;
      await mark(row.id, {
        status: 'sent',
        sent_at: new Date().toISOString(),
        error: null,
        tickets: ok.map((t) => ({ token: t.token, id: t.ticket.id })) as unknown as Json,
      });
    } else if (rt.every((t) => t.ticket.status === 'error' && t.ticket.error === 'TransportError')) {
      if (row.attempts >= MAX_ATTEMPTS) {
        result.failed++;
        await mark(row.id, { status: 'failed', error: 'transport_error' });
      } else {
        result.retried++;
        await mark(row.id, { status: 'pending', error: 'transport_error' });
      }
    } else if (rt.every((t) => isDeviceNotRegistered(t.ticket))) {
      result.skipped++;
      await mark(row.id, { status: 'skipped', error: 'no_device' });
    } else {
      const first = rt.map((t) => t.ticket).find((t) => t.status === 'error' && t.error !== 'TransportError');
      result.failed++;
      const code = first && first.status === 'error' ? (first.error ?? first.message) : 'send_failed';
      await mark(row.id, { status: 'failed', error: String(code).slice(0, 300) });
    }
  }

  await flushMarks();
  if (gone.size > 0) result.tokensDeleted = await deleteTokens(db, [...gone]);
  return result;
}

/** Delete device tokens in chunks (never throws; returns how many were deleted). */
export async function deleteTokens(db: AdminClient, tokens: string[]): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < tokens.length; i += DELETE_CHUNK) {
    const chunk = tokens.slice(i, i + DELETE_CHUNK);
    try {
      const res = await db.from('push_tokens').delete().in('token', chunk);
      if (!res.error) deleted += chunk.length;
    } catch {
      // retried the next time the token is found dead
    }
  }
  return deleted;
}
