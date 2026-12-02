import type { NotificationItem } from '@stoodley/core';

import { DEMO_NOW } from '@/lib/demo';

const ago = (minutes: number) => new Date(DEMO_NOW.getTime() - minutes * 60_000).toISOString();

const readAt = (minutes: number) => ago(minutes);

/** Newest first. Two are unread. */
const base: NotificationItem[] = [
  {
    id: 6,
    kind: 'study_set_ready',
    data: { study_set_ids: ['set-krebs'], batch_id: null, course_id: 'c-bio', ready_count: 1, failed_count: 0, title: 'Cellular Respiration', kind: 'flashcards' },
    created_at: ago(35),
    read_at: null,
  },
  {
    id: 5,
    kind: 'exam_countdown',
    data: { exam_id: 'e-calc', exam_name: 'Final exam', course_id: 'c-calc', course_name: 'Calculus I', days_left: 7, starts_at: '2026-12-10T09:00:00', readiness: 72 },
    created_at: ago(6 * 60),
    read_at: null,
  },
  {
    id: 4,
    kind: 'daily_reminder',
    data: { day: '2026-11-30', minutes_today: 10, goal_minutes: 30, sessions_left: 2, minutes_planned_left: 35 },
    created_at: ago(15 * 60),
    read_at: readAt(14 * 60),
  },
  {
    id: 3,
    kind: 'streak_at_risk',
    data: { day: '2026-11-30', streak: 12 },
    created_at: ago(34 * 60),
    read_at: readAt(33 * 60),
  },
  {
    id: 2,
    kind: 'study_set_ready',
    data: { study_set_ids: ['set-a', 'set-b', 'set-c', 'set-d'], batch_id: 'b-1', course_id: 'c-psyc', ready_count: 4, failed_count: 0, title: 'Working memory', kind: 'quiz' },
    created_at: ago(3 * 24 * 60),
    read_at: readAt(3 * 24 * 60 - 20),
  },
  {
    id: 1,
    kind: 'exam_countdown',
    data: { exam_id: 'e-bio', exam_name: 'Final exam', course_id: 'c-bio', course_name: 'Biology 101', days_left: 7, starts_at: '2026-12-14T09:00:00', readiness: 64 },
    created_at: ago(5 * 24 * 60),
    read_at: readAt(5 * 24 * 60 - 60),
  },
];

/** Mutable so marking read in demo mode sticks until reload. */
const readIds = new Set<number>(base.filter((n) => n.read_at).map((n) => n.id));

export function demoNotifications(before?: string, limit = 20): NotificationItem[] {
  return base
    .filter((n) => !before || n.created_at < before)
    .slice(0, limit)
    .map((n) => (readIds.has(n.id) ? { ...n, read_at: n.read_at ?? DEMO_NOW.toISOString() } : { ...n, read_at: null }));
}

export function demoUnreadCount(): number {
  return base.filter((n) => !readIds.has(n.id)).length;
}

export function demoMarkRead(ids: readonly number[] | 'all'): number {
  const before = demoUnreadCount();
  for (const n of base) if (ids === 'all' || ids.includes(n.id)) readIds.add(n.id);
  return before - demoUnreadCount();
}
