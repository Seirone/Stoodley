import { z } from 'zod';
import type { StoodleyClient } from '../client';
import { BADGE_CATALOGUE } from '../badges';
import type { BadgeDefinition } from '../badges';
import { currentUserId, parseInput, unwrap, unwrapList } from './_util';
import type { NotificationSettings } from '../notifications';

/**
 * Notification settings + badges for the Settings and Profile screens (docs/product-logic.md section 7/8).
 * Owner: engagement builder (C). The SIGNATURES are frozen.
 * Push token registration stays in ./profile.ts (registerPushToken / unregisterPushToken).
 */

const SETTINGS_COLUMNS =
  'notify_daily_reminder, daily_reminder_time, notify_exam_countdown, notify_streak_at_risk, notify_study_set_ready, quiet_hours_start, quiet_hours_end, timezone';

/** 'HH:MM' or 'HH:MM:SS' (24 h, local). */
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'time must be HH:MM');

const notificationPatchSchema = z
  .object({
    notify_daily_reminder: z.boolean(),
    daily_reminder_time: timeSchema,
    notify_exam_countdown: z.boolean(),
    notify_streak_at_risk: z.boolean(),
    notify_study_set_ready: z.boolean(),
    quiet_hours_start: timeSchema,
    quiet_hours_end: timeSchema,
  })
  .partial()
  .strict();

export async function getNotificationSettings(client: StoodleyClient): Promise<NotificationSettings> {
  return unwrap(await client.from('profiles').select(SETTINGS_COLUMNS).single()) as NotificationSettings;
}

/** Validated patch (times 'HH:MM'; quiet start == end means quiet hours are off). */
export async function updateNotificationSettings(
  client: StoodleyClient,
  patch: Partial<Omit<NotificationSettings, 'timezone'>>,
): Promise<NotificationSettings> {
  const v = parseInput(notificationPatchSchema, patch);
  if (Object.keys(v).length === 0) return getNotificationSettings(client);
  const uid = await currentUserId(client);
  return unwrap(await client.from('profiles').update(v).eq('id', uid).select(SETTINGS_COLUMNS).single()) as NotificationSettings;
}

export interface BadgeStatus extends BadgeDefinition {
  earned: boolean;
  earned_at: string | null;
}

/** The full catalogue (14) merged with the learner's user_badges rows, earned first (by earned_at). */
export async function getBadges(client: StoodleyClient): Promise<BadgeStatus[]> {
  const rows = unwrapList(await client.from('user_badges').select('badge, earned_at'));
  const earnedAt = new Map(rows.map((r) => [r.badge, r.earned_at]));
  const all: BadgeStatus[] = BADGE_CATALOGUE.map((b) => ({ ...b, earned: earnedAt.has(b.key), earned_at: earnedAt.get(b.key) ?? null }));
  const order = new Map(BADGE_CATALOGUE.map((b, i) => [b.key, i]));
  return all.sort((a, b) => {
    if (a.earned !== b.earned) return a.earned ? -1 : 1;
    if (a.earned && b.earned && a.earned_at !== b.earned_at) return (a.earned_at ?? '') < (b.earned_at ?? '') ? -1 : 1;
    return (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0);
  });
}
