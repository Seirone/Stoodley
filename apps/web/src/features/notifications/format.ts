import type { DbStudySetKind, NotificationItem } from '@stoodley/core';

import { DEMO_NOW, isDemo } from '@/lib/demo';
import { studySetHref } from '@/lib/styles';

/** "just now", "35m ago", "6h ago", "3d ago", then a short date. */
export function relativeTime(iso: string): string {
  const now = isDemo ? DEMO_NOW : new Date();
  const mins = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)}h ago`;
  if (mins < 60 * 24 * 7) return `${Math.floor(mins / (60 * 24))}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const SET_KINDS: readonly string[] = ['flashcards', 'notes', 'quiz', 'written_test', 'podcast', 'lesson'];

/**
 * Notification `url` (a mobile app path) -> web route. `/study-sets/{id}` has no web route: the study set opens by
 * its kind (flashcards, quiz, notes...). `/`, `/planner` and `/courses/{id}` exist on web as they are.
 */
export function webHref(item: NotificationItem, url: string): string {
  const m = /^\/study-sets\/([^/?#]+)/.exec(url);
  if (m) {
    const kind = item.kind === 'study_set_ready' ? item.data.kind : '';
    const href = SET_KINDS.includes(kind) ? studySetHref(kind as DbStudySetKind, m[1]!) : null;
    return href ?? (item.kind === 'study_set_ready' ? `/courses/${item.data.course_id}` : '/library');
  }
  return url;
}
