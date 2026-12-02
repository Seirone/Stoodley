import type { DbStudySetKind, StudySetOverview } from '@stoodley/core';

import type { IconName } from '@/components';
import type { AccentName } from '@/theme';

export interface KindMeta {
  label: string;
  accent: AccentName;
  icon: IconName;
}

export const KIND_META: Record<DbStudySetKind, KindMeta> = {
  flashcards: { label: 'Cards', accent: 'pink', icon: 'cards' },
  notes: { label: 'Notes', accent: 'violet', icon: 'list' },
  quiz: { label: 'Quiz', accent: 'blue', icon: 'help-circle' },
  podcast: { label: 'Podcast', accent: 'green', icon: 'headphones' },
  written_test: { label: 'Test', accent: 'coral', icon: 'edit-2' },
  lesson: { label: 'Lesson', accent: 'amber', icon: 'graduation-cap' },
};

export function itemRoute(s: StudySetOverview): string {
  switch (s.kind) {
    case 'flashcards':
      return `/deck/${s.id}`;
    case 'notes':
      return `/notes/${s.id}`;
    case 'quiz':
      return `/quiz/${s.id}`;
    case 'podcast':
      return `/podcasts/${s.id}`;
    case 'written_test':
      return `/test/${s.id}`;
    case 'lesson':
      return `/tutor/${s.course_id}/lesson/${s.id}`;
  }
}

/** "Biology 101 · 40 cards · 45% known" and friends. */
export function itemSubtitle(s: StudySetOverview): string {
  const parts: string[] = [s.course_name];
  switch (s.kind) {
    case 'flashcards':
      parts.push(`${s.item_count} cards`);
      if (s.progress_count != null && s.item_count > 0) parts.push(`${Math.round((s.progress_count / s.item_count) * 100)}% known`);
      break;
    case 'notes':
      parts.push(`${s.item_count} sections`);
      if (s.key_term_count != null) parts.push(`${s.key_term_count} terms`);
      break;
    case 'quiz':
      parts.push(`${s.item_count} Qs`);
      if (s.best_score_percent != null) parts.push(`best ${Math.round(s.best_score_percent)}%`);
      break;
    case 'podcast':
      if (s.duration_seconds != null) parts.push(`${Math.max(1, Math.round(s.duration_seconds / 60))} min episode`);
      break;
    case 'written_test':
      parts.push(`${s.item_count} questions`);
      if (s.best_score_percent != null) parts.push(`${Math.round(s.best_score_percent)}%`);
      break;
    case 'lesson':
      parts.push(`lesson ${s.progress_count ?? 0}/${s.item_count}`);
      break;
  }
  return parts.join(' · ');
}
