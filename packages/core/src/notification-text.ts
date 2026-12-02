import type { NotificationDataByKind, NotificationKind, PushData } from './notifications';

/**
 * Title / body copy and deep link for every notification kind. The ONE place this copy lives: the push worker
 * (workers/src/notifications/messages.ts) and the in-app inbox (notificationText) both render through it.
 * Pure: no I/O. `data` is `notification_log.data` as written by the SQL producers (migration 20261203000300).
 */

export interface NotificationContent {
  title: string;
  body: string;
  /** The push `data` payload (deep link). Open `data.url` with the app router. */
  data: PushData;
}

/** One inbox row (listNotifications). `data` is the stored payload for its kind. */
export type NotificationItem = {
  [K in NotificationKind]: {
    id: number;
    kind: K;
    data: NotificationDataByKind[K];
    created_at: string;
    /** null = unread */
    read_at: string | null;
  };
}[NotificationKind];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function setKindLabel(kind: string): string {
  switch (kind) {
    case 'written_test':
      return 'practice test';
    case 'flashcards':
      return 'flashcards';
    default:
      return String(kind ?? 'study set').replace(/_/g, ' ');
  }
}

function studySetReady(d: NotificationDataByKind['study_set_ready']): NotificationContent {
  const ids = d.study_set_ids ?? [];
  const failedText = d.failed_count > 0 ? ` ${d.failed_count} couldn't be generated.` : '';
  if (d.ready_count <= 1) {
    const id = ids[0];
    return {
      title: `Your ${setKindLabel(d.kind)} is ready`,
      body: `“${d.title}” is ready to study.${failedText}`,
      data: {
        type: 'study_set_ready',
        url: id ? `/study-sets/${id}` : `/courses/${d.course_id}`,
        study_set_ids: ids,
        batch_id: d.batch_id,
        course_id: d.course_id,
      },
    };
  }
  return {
    title: 'Your study kit is ready',
    body: `${d.ready_count} study sets from “${d.title}” are ready.${failedText}`,
    data: {
      type: 'study_set_ready',
      url: `/courses/${d.course_id}`,
      study_set_ids: ids,
      batch_id: d.batch_id,
      course_id: d.course_id,
    },
  };
}

function dailyReminder(d: NotificationDataByKind['daily_reminder']): NotificationContent {
  const left = Math.max(0, Math.round(d.goal_minutes - d.minutes_today));
  const body =
    Number(d.sessions_left) > 0
      ? `${plural(Number(d.sessions_left), 'session')} planned today · ${Math.round(Number(d.minutes_planned_left))} min`
      : `${left} min to reach today's goal`;
  return { title: 'Time to study', body, data: { type: 'daily_reminder', url: '/planner' } };
}

function streakAtRisk(d: NotificationDataByKind['streak_at_risk']): NotificationContent {
  return {
    title: `Keep your ${d.streak}-day streak`,
    body: 'A few minutes of study before midnight keeps it going.',
    data: { type: 'streak_at_risk', url: '/' },
  };
}

function examCountdown(d: NotificationDataByKind['exam_countdown']): NotificationContent {
  return {
    title: `${d.course_name}: ${d.exam_name} in ${plural(d.days_left, 'day')}`,
    body: `You're ${Math.round(Number(d.readiness))}% ready. Today's plan is waiting.`,
    data: { type: 'exam_countdown', url: `/courses/${d.course_id}`, exam_id: d.exam_id, course_id: d.course_id },
  };
}

/** Copy + deep link for one notification. Throws on an unknown kind. */
export function notificationContent<K extends NotificationKind>(kind: K, data: NotificationDataByKind[K]): NotificationContent {
  switch (kind) {
    case 'study_set_ready':
      return studySetReady(data as NotificationDataByKind['study_set_ready']);
    case 'daily_reminder':
      return dailyReminder(data as NotificationDataByKind['daily_reminder']);
    case 'streak_at_risk':
      return streakAtRisk(data as NotificationDataByKind['streak_at_risk']);
    case 'exam_countdown':
      return examCountdown(data as NotificationDataByKind['exam_countdown']);
    default:
      throw new Error(`unknown notification kind: ${String(kind)}`);
  }
}

/** Inbox row -> the same title / body the push showed, plus `url` (= data.url) to open on tap. */
export function notificationText(item: Pick<NotificationItem, 'kind' | 'data'>): NotificationContent & { url: string } {
  const c = notificationContent(item.kind, item.data as never);
  return { ...c, url: c.data.url };
}
