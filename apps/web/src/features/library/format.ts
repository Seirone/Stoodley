import type { DbStudySetKind, StudySetOverview } from '@stoodley/core';

import { DEMO_NOW, isDemo } from '@/lib/demo';

export { KINDS as KIND_META, type KindMeta } from '@/lib/styles';

export const KIND_ORDER: readonly DbStudySetKind[] = ['notes', 'flashcards', 'quiz', 'written_test', 'podcast', 'lesson'];

export function itemHref(s: StudySetOverview): string {
  switch (s.kind) {
    case 'flashcards':
      return `/flashcards/${s.id}`;
    case 'notes':
    case 'podcast':
      return `/notes/${s.id}`;
    case 'quiz':
    case 'written_test':
      return `/quiz/${s.id}`;
    case 'lesson':
      return '/tutor';
  }
}

const now = () => (isDemo ? DEMO_NOW : new Date());

/** "2h ago", "Today", "Yesterday", "Nov 29". */
export function when(iso: string | null, style: 'ago' | 'day'): string {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = now().getTime() - d.getTime();
  const hours = Math.floor(diff / 3600_000);
  if (style === 'ago') {
    if (hours < 1) return 'just now';
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
  } else {
    if (hours < 24 && d.getDate() === now().getDate()) return 'Today';
    if (hours < 48) return 'Yesterday';
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function itemSortTime(s: StudySetOverview): number {
  return new Date(s.last_studied_at ?? s.created_at).getTime();
}

export interface ItemText {
  course: string;
  meta: string;
  /** 0..1 or null for no bar. */
  progress: number | null;
}

/** Card copy per kind, matching the design where the data exists. */
export function itemText(s: StudySetOverview): ItemText {
  const day = when(s.last_studied_at ?? s.created_at, 'day');
  const pct = (n: number) => Math.round(n);
  switch (s.kind) {
    case 'flashcards': {
      const known = s.progress_count != null && s.item_count > 0 ? s.progress_count / s.item_count : null;
      return {
        course: `${s.course_name} · ${s.item_count} cards`,
        progress: known,
        meta: known != null ? `${pct(known * 100)}% known${s.last_studied_at ? ` · studied ${when(s.last_studied_at, 'ago')}` : ''}` : 'Not studied yet',
      };
    }
    case 'notes':
      return {
        course: `${s.course_name} · ${s.item_count} sections`,
        progress: null,
        meta: [s.key_term_count != null ? `${s.key_term_count} key terms` : null, day].filter(Boolean).join(' · '),
      };
    case 'quiz':
      return {
        course: `${s.course_name} · ${s.item_count} questions`,
        progress: s.best_score_percent != null ? s.best_score_percent / 100 : null,
        meta: s.best_score_percent != null ? `Best ${pct(s.best_score_percent)}%` : 'Not attempted yet',
      };
    case 'written_test':
      return {
        course: `${s.course_name} · ${s.item_count} questions`,
        progress: null,
        meta: s.best_score_percent != null ? `Scored ${pct(s.best_score_percent)}% · ${when(s.last_studied_at, 'day')}` : 'Not attempted yet',
      };
    case 'podcast':
      return {
        course: `${s.course_name}${s.duration_seconds != null ? ` · ${Math.max(1, Math.round(s.duration_seconds / 60))} min` : ''}`,
        progress: null,
        meta: `Added ${day}`,
      };
    case 'lesson': {
      const done = s.progress_count ?? 0;
      return {
        course: `${s.course_name} · ${s.item_count} parts`,
        progress: s.item_count > 0 ? done / s.item_count : null,
        meta: done >= s.item_count ? 'Completed' : done > 0 ? `Part ${done + 1} of ${s.item_count} in progress` : 'Not started',
      };
    }
  }
}
