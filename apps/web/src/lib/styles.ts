/**
 * One source of truth for colour-keyed and kind-keyed styling, so every screen shows a course or a study-set kind the
 * same way. Class names are written out in full so Tailwind can see them.
 */
import type { DbStudySetKind } from '@stoodley/core';
import { CircleHelp, Copy, GraduationCap, Headphones, List, Pencil, type LucideIcon } from 'lucide-react';

/** Accent family classes per course colour key (`courses.color`). */
export interface Accent {
  /** Tinted background with deep text (chips, session blocks, exam cards). */
  tint: string;
  /** Solid foreground colour as a background (dots, swatches, bar fills, hero). */
  solid: string;
  /** Icon tile: tinted background with foreground-coloured icon. */
  tile: string;
}

export const ACCENTS: Record<string, Accent> = {
  violet: { tint: 'bg-violet-bg text-violet-deep', solid: 'bg-violet-fg', tile: 'bg-violet-bg text-violet-fg' },
  blue: { tint: 'bg-blue-bg text-blue-deep', solid: 'bg-blue-fg', tile: 'bg-blue-bg text-blue-fg' },
  green: { tint: 'bg-green-bg text-green-deep', solid: 'bg-green-fg', tile: 'bg-green-bg text-green-fg' },
  pink: { tint: 'bg-pink-bg text-pink-deep', solid: 'bg-pink-fg', tile: 'bg-pink-bg text-pink-fg' },
  amber: { tint: 'bg-amber-bg text-amber-deep', solid: 'bg-amber-fg', tile: 'bg-amber-bg text-amber-fg' },
  coral: { tint: 'bg-coral-bg text-coral-deep', solid: 'bg-coral-fg', tile: 'bg-coral-bg text-coral-fg' },
  teal: { tint: 'bg-teal-bg text-teal-deep', solid: 'bg-teal-fg', tile: 'bg-teal-bg text-teal-fg' },
};

/** Accent for a course colour key (violet when unknown). */
export function accent(key: string | null | undefined): Accent {
  return ACCENTS[key ?? ''] ?? ACCENTS.violet!;
}

/** Course colour key -> solid swatch class. */
export const courseSwatch: Record<string, string> = Object.fromEntries(Object.entries(ACCENTS).map(([k, a]) => [k, a.solid]));

export interface KindMeta {
  /** Plural filter-chip label ("Quizzes"). */
  chip: string;
  /** Singular badge label ("Quiz"). */
  badge: string;
  icon: LucideIcon;
  /** Icon tile classes. */
  tile: string;
  /** Badge classes. */
  pill: string;
  /** Progress fill class. */
  fill: string;
}

/** Study-set kind visuals (from the Library design). */
export const KINDS: Record<DbStudySetKind, KindMeta> = {
  flashcards: { chip: 'Flashcards', badge: 'Flashcards', icon: Copy, tile: 'bg-pink-bg text-pink-fg', pill: 'bg-pink-bg text-pink-deep', fill: 'bg-pink-fg' },
  notes: { chip: 'Notes', badge: 'Notes', icon: List, tile: 'bg-violet-bg text-violet-fg', pill: 'bg-violet-bg text-violet-deep', fill: 'bg-violet-fg' },
  quiz: { chip: 'Quizzes', badge: 'Quiz', icon: CircleHelp, tile: 'bg-blue-bg text-blue-fg', pill: 'bg-blue-bg text-blue-deep', fill: 'bg-blue-fg' },
  written_test: { chip: 'Tests', badge: 'Written test', icon: Pencil, tile: 'bg-coral-bg text-coral-fg', pill: 'bg-coral-bg text-coral-deep', fill: 'bg-coral-fg' },
  podcast: { chip: 'Podcasts', badge: 'Podcast', icon: Headphones, tile: 'bg-green-bg text-green-fg', pill: 'bg-green-bg text-green-deep', fill: 'bg-green-fg' },
  lesson: { chip: 'Lessons', badge: 'Lesson', icon: GraduationCap, tile: 'bg-amber-bg text-amber-fg', pill: 'bg-amber-bg text-amber-deep', fill: 'bg-gold' },
};

export const KIND_LABEL: Record<DbStudySetKind, string> = Object.fromEntries(Object.entries(KINDS).map(([k, m]) => [k, m.badge])) as Record<DbStudySetKind, string>;

/** Web route a study set opens in. Null when there is nothing to open. */
export function studySetHref(kind: DbStudySetKind, id: string | null): string | null {
  switch (kind) {
    case 'flashcards':
      return id ? `/flashcards/${id}` : null;
    case 'quiz':
    case 'written_test':
      return id ? `/quiz/${id}` : null;
    case 'notes':
    case 'podcast':
      return id ? `/notes/${id}` : null;
    case 'lesson':
      return '/tutor';
  }
}
