import type { Json } from '@stoodley/core';
import { isDeviceNotRegistered, type PushSender } from '../lib/push';
import type { AdminClient } from '../lib/supabase';
import { deleteTokens } from './drain';

/**
 * Expo receipts (docs/product-logic.md 7.3): for rows sent between 30 minutes and 24 hours ago, fetch the receipts
 * and delete tokens whose receipt says DeviceNotRegistered. Rows whose receipts are not ready yet are retried on
 * the next run until they leave the 24 h window.
 */

export interface ReceiptsResult {
  rows: number;
  tickets: number;
  tokensDeleted: number;
  checked: number;
}

const MAX_TICKETS = 1000;
const MIN_AGE_MS = 30 * 60 * 1000;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Rows whose receipts are still missing after this long are given up on (they would block newer rows). */
const GIVE_UP_AGE_MS = 12 * 60 * 60 * 1000;

interface SentRow {
  id: number;
  tickets: Json | null;
  sent_at?: string | null;
}

function ticketsOf(row: SentRow): { token: string; id: string }[] {
  if (!Array.isArray(row.tickets)) return [];
  const out: { token: string; id: string }[] = [];
  for (const t of row.tickets) {
    if (t && typeof t === 'object' && !Array.isArray(t) && typeof t.id === 'string' && typeof t.token === 'string') {
      out.push({ token: t.token, id: t.id });
    }
  }
  return out;
}

export async function checkPushReceipts(
  deps: { db: AdminClient; push: PushSender },
  opts: { now?: Date } = {},
): Promise<ReceiptsResult> {
  const { db, push } = deps;
  const now = opts.now ?? new Date();
  const result: ReceiptsResult = { rows: 0, tickets: 0, tokensDeleted: 0, checked: 0 };

  const res = await db
    .from('notification_log')
    .select('id, tickets, sent_at')
    .eq('status', 'sent')
    .is('receipts_checked_at', null)
    .gte('sent_at', new Date(now.getTime() - MAX_AGE_MS).toISOString())
    .lte('sent_at', new Date(now.getTime() - MIN_AGE_MS).toISOString())
    .order('sent_at', { ascending: true })
    .limit(500);
  if (res.error) throw new Error(`notification_log load failed: ${res.error.message}`);

  const rows: { row: SentRow; tickets: { token: string; id: string }[] }[] = [];
  let total = 0;
  for (const row of (res.data ?? []) as unknown as SentRow[]) {
    const tickets = ticketsOf(row);
    if (total + tickets.length > MAX_TICKETS && rows.length > 0) break;
    rows.push({ row, tickets });
    total += tickets.length;
  }
  result.rows = rows.length;
  result.tickets = total;
  if (rows.length === 0) return result;

  const ids = rows.flatMap((r) => r.tickets.map((t) => t.id));
  const checkedAt = now.toISOString();
  const markChecked = async (id: number) => {
    try {
      await db.from('notification_log').update({ receipts_checked_at: checkedAt }).eq('id', id);
      result.checked++;
    } catch {
      // checked again next run
    }
  };

  // Rows without ticket ids have nothing to check.
  for (const r of rows.filter((x) => x.tickets.length === 0)) await markChecked(r.row.id);
  if (ids.length === 0) return result;

  const receipts = await push.getReceipts(ids);
  const gone = new Set<string>();
  for (const r of rows) {
    if (r.tickets.length === 0) continue;
    let complete = true;
    for (const t of r.tickets) {
      const receipt = receipts[t.id];
      if (!receipt) {
        complete = false;
        continue;
      }
      if (isDeviceNotRegistered(receipt)) gone.add(t.token);
    }
    const sentAt = r.row.sent_at ? Date.parse(r.row.sent_at) : NaN;
    const stale = Number.isFinite(sentAt) && now.getTime() - sentAt > GIVE_UP_AGE_MS;
    if (complete || stale) await markChecked(r.row.id);
  }
  if (gone.size > 0) result.tokensDeleted = await deleteTokens(db, [...gone]);
  return result;
}
