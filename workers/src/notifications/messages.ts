import { notificationContent, type NotificationDataByKind, type NotificationKind, type PushData } from '@stoodley/core';
import type { PushMessage } from '../lib/push';

/**
 * Delivery settings per notification kind (docs/product-logic.md 7.2). Pure: no I/O. The title / body copy and the
 * deep link live in @stoodley/core (notificationContent), shared with the in-app inbox (notificationText).
 * `data` is `notification_log.data` as written by the SQL producers.
 */

export interface RenderOptions {
  /** Learner is in quiet hours: deliver silently (no sound, passive on iOS). */
  quiet?: boolean;
  /** notification_log.dedupe_key: makes the collapse id `kind:dedupe_key` so a repeat replaces the earlier push. */
  dedupeKey?: string;
}

export type RenderedNotification = Omit<PushMessage, 'to'> & {
  title: string;
  body: string;
  data: PushData;
  channelId: 'default' | 'reminders';
  collapseId: string;
  ttlSeconds: number;
};

const DAY_SECONDS = 24 * 60 * 60;
/** Scheduled notifications are only useful for a while. */
const SCHEDULED_TTL_SECONDS = 3600;

export function renderNotification<K extends NotificationKind>(
  kind: K,
  data: NotificationDataByKind[K],
  opts: RenderOptions = {},
): RenderedNotification {
  const part = notificationContent(kind, data);
  // Quiet hours only silence study_set_ready; scheduled reminders are sent anyway (the learner chose the time).
  const quiet = opts.quiet === true && kind === 'study_set_ready';
  return {
    ...part,
    channelId: kind === 'study_set_ready' ? 'default' : 'reminders',
    collapseId: opts.dedupeKey ? `${kind}:${opts.dedupeKey}` : kind,
    ttlSeconds: kind === 'study_set_ready' ? DAY_SECONDS : SCHEDULED_TTL_SECONDS,
    ...(quiet ? { sound: null, interruptionLevel: 'passive' as const } : {}),
  };
}
