import type { StoodleyClient } from '../client';
import { StoodleyError } from '../errors';
import { NOTIFICATION_KINDS } from '../notifications';
import type { NotificationItem } from '../notification-text';
import { check, unwrap, unwrapList } from './_util';

/**
 * In-app notification inbox + unread badge (migration 20261204000400_notification_inbox).
 * Rows are the learner's own `notification_log` rows that were, or would have been, pushed (never failed ones),
 * kept for 30 days. Render each with notificationText(item) (same copy as the push) and open its `url` on tap.
 * The table is in the Realtime publication: subscribe to INSERT/UPDATE on public.notification_log to refresh the
 * badge live (RLS limits events to the signed-in learner).
 */

/** The only columns a learner may select (column-level grant). */
const INBOX_COLUMNS = 'id, kind, data, created_at, read_at';

const isKnownKind = (k: string) => (NOTIFICATION_KINDS as readonly string[]).includes(k);

/**
 * Newest first. `limit` 1..100 (default 30). `before`: an ISO timestamp (the `created_at` of the last item you
 * have) for the next page. Rows of a kind this app version does not know are skipped.
 */
export async function listNotifications(
  client: StoodleyClient,
  opts: { limit?: number; before?: string } = {},
): Promise<NotificationItem[]> {
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 30), 1), 100);
  let q = client.from('notification_log').select(INBOX_COLUMNS);
  if (opts.before) {
    if (Number.isNaN(Date.parse(opts.before))) throw new StoodleyError('validation', 'before: expected an ISO timestamp');
    q = q.lt('created_at', opts.before);
  }
  const rows = unwrapList(await q.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit));
  return rows
    .filter((r) => isKnownKind(r.kind))
    .map((r) => ({ id: Number(r.id), kind: r.kind, data: r.data, created_at: r.created_at, read_at: r.read_at }) as NotificationItem);
}

/** Unread count for the badge (a HEAD request: no rows are transferred). */
export async function countUnreadNotifications(client: StoodleyClient): Promise<number> {
  const res = await client.from('notification_log').select('id', { count: 'exact', head: true }).is('read_at', null);
  check(res);
  return res.count ?? 0;
}

/**
 * Mark notifications read: a list of ids (at most 500) or 'all'. Returns how many changed (already-read and unknown
 * ids are ignored). Throws 'invalid_ids' (more than 500), 'validation', 'not_authenticated'.
 */
export async function markNotificationsRead(client: StoodleyClient, ids: readonly number[] | 'all'): Promise<number> {
  if (ids !== 'all') {
    if (!Array.isArray(ids) || ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      throw new StoodleyError('validation', 'ids: expected positive integer ids or "all"');
    }
    if (ids.length === 0) return 0;
    if (ids.length > 500) throw new StoodleyError('invalid_ids', 'invalid_ids');
  }
  const n = unwrap(await client.rpc('mark_notifications_read', ids === 'all' ? {} : { p_ids: [...ids] }));
  return Number(n);
}
