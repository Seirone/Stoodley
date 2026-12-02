import type { Profile } from './types';

/**
 * Push notification contract (docs/product-logic.md section 7). FROZEN by the architect.
 * The SQL producers (migration 20261203000300) write `notification_log.kind` + `data`; the worker renders the
 * text and sends `PushData` to the device; the apps route on `PushData.type`.
 */

export const NOTIFICATION_KINDS = ['study_set_ready', 'daily_reminder', 'streak_at_risk', 'exam_countdown'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Profile toggle per kind (all default on). */
export const NOTIFICATION_PREFERENCE: Record<NotificationKind, keyof Profile> = {
  study_set_ready: 'notify_study_set_ready',
  daily_reminder: 'notify_daily_reminder',
  streak_at_risk: 'notify_streak_at_risk',
  exam_countdown: 'notify_exam_countdown',
};

/** Fixed local send windows of the scheduled kinds (the daily reminder uses profiles.daily_reminder_time). */
export const NOTIFICATION_SCHEDULE = {
  /** Streak-at-risk check, local time. */
  streakAtRisk: '20:00',
  /** Exam countdown, local time, on the days in `examCountdownDays` before the exam's local date. */
  examCountdown: '09:00',
  examCountdownDays: [7, 3, 1] as const,
  /** A scheduled notification not sent within this many minutes of its time is dropped. */
  windowMinutes: 60,
  defaultQuietHours: { start: '22:00', end: '07:00' },
} as const;

/** `notification_log.data` per kind, as written by SQL. */
export interface NotificationDataByKind {
  study_set_ready: {
    study_set_ids: string[];
    batch_id: string | null;
    course_id: string;
    ready_count: number;
    failed_count: number;
    /** Title and kind of the first ready set. */
    title: string;
    kind: string;
  };
  daily_reminder: {
    day: string;
    minutes_today: number;
    goal_minutes: number;
    sessions_left: number;
    minutes_planned_left: number;
  };
  streak_at_risk: { day: string; streak: number };
  exam_countdown: {
    exam_id: string;
    exam_name: string;
    course_id: string;
    course_name: string;
    days_left: 1 | 3 | 7;
    starts_at: string;
    readiness: number;
  };
}

/** The `data` payload delivered to the device (deep link). `url` is an app path: open it with the router. */
export type PushData =
  | { type: 'study_set_ready'; url: string; study_set_ids: string[]; batch_id: string | null; course_id: string }
  | { type: 'daily_reminder'; url: '/planner' }
  | { type: 'streak_at_risk'; url: '/' }
  | { type: 'exam_countdown'; url: string; exam_id: string; course_id: string };

/** Settings screen "Notifications" block + quiet hours (times are 'HH:MM' or 'HH:MM:SS', local). */
export type NotificationSettings = Pick<
  Profile,
  | 'notify_daily_reminder'
  | 'daily_reminder_time'
  | 'notify_exam_countdown'
  | 'notify_streak_at_risk'
  | 'notify_study_set_ready'
  | 'quiet_hours_start'
  | 'quiet_hours_end'
  | 'timezone'
>;
