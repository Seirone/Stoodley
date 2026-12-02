import type { NotificationItem } from '@stoodley/core';

import { DEMO_NOW } from '@/lib/demo';

const COURSE_CALC = '00000000-0000-4000-8000-0000000000c1';
const COURSE_BIO = '00000000-0000-4000-8000-0000000000c2';
const SET_KREBS = '00000000-0000-4000-8000-0000000000d1';
const ago = (hours: number) => new Date(DEMO_NOW.getTime() - hours * 3_600_000).toISOString();

/** Six inbox rows, two unread. Mutable so "mark read" works in demo mode. */
export const demoInbox: NotificationItem[] = [
  { id: 6, kind: 'study_set_ready', created_at: ago(0.4), read_at: null, data: { study_set_ids: [SET_KREBS], batch_id: null, course_id: COURSE_BIO, ready_count: 1, failed_count: 0, title: 'Krebs Cycle deck', kind: 'flashcards' } },
  { id: 5, kind: 'exam_countdown', created_at: ago(3), read_at: null, data: { exam_id: 'e1', exam_name: 'Final', course_id: COURSE_CALC, course_name: 'Calculus I', days_left: 7, starts_at: '2026-12-10T14:00:00', readiness: 72 } },
  { id: 4, kind: 'streak_at_risk', created_at: ago(15), read_at: ago(14), data: { day: '2026-11-30', streak: 12 } },
  { id: 3, kind: 'daily_reminder', created_at: ago(24), read_at: ago(23), data: { day: '2026-11-30', minutes_today: 5, goal_minutes: 30, sessions_left: 2, minutes_planned_left: 35 } },
  { id: 2, kind: 'study_set_ready', created_at: ago(50), read_at: ago(48), data: { study_set_ids: ['q1', 'q2', 'q3'], batch_id: 'b1', course_id: COURSE_CALC, ready_count: 3, failed_count: 0, title: 'Related Rates lecture', kind: 'notes' } },
  { id: 1, kind: 'daily_reminder', created_at: ago(72), read_at: ago(71), data: { day: '2026-11-28', minutes_today: 0, goal_minutes: 30, sessions_left: 0, minutes_planned_left: 0 } },
];

export function demoUnreadCount(): number {
  return demoInbox.filter((n) => !n.read_at).length;
}

export function demoMarkRead(ids: readonly number[] | 'all'): void {
  const stamp = DEMO_NOW.toISOString();
  for (let i = 0; i < demoInbox.length; i++) {
    const n = demoInbox[i]!;
    if (!n.read_at && (ids === 'all' || ids.includes(n.id))) demoInbox[i] = { ...n, read_at: stamp };
  }
}
