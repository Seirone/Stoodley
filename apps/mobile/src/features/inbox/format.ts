import type { NotificationItem } from '@stoodley/core';

import type { IconName } from '@/components';
import { studySetHref } from '@/features/home-create/helpers';
import type { AccentName } from '@/theme';

export const KIND_META: Record<NotificationItem['kind'], { icon: IconName; accent: AccentName }> = {
  study_set_ready: { icon: 'sparkle', accent: 'violet' },
  daily_reminder: { icon: 'clock', accent: 'blue' },
  streak_at_risk: { icon: 'flame', accent: 'amber' },
  exam_countdown: { icon: 'calendar', accent: 'coral' },
};

/** Mobile route for an inbox row. Study sets are opened by kind (known from the row), so no lookup is needed. */
export function inboxHref(item: NotificationItem): string {
  switch (item.kind) {
    case 'study_set_ready': {
      const d = item.data;
      const id = d.study_set_ids?.[0];
      if (d.ready_count <= 1 && id) return studySetHref(d.kind as Parameters<typeof studySetHref>[0], id, d.course_id) ?? `/courses/${d.course_id}`;
      return `/courses/${d.course_id}`;
    }
    case 'daily_reminder':
      return '/planner';
    case 'streak_at_risk':
      return '/home';
    case 'exam_countdown':
      return `/courses/${item.data.course_id}`;
  }
}

/** "5 min ago", "3 h ago", "2 d ago", then a short date. */
export function timeAgo(iso: string, now: Date): string {
  const mins = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
