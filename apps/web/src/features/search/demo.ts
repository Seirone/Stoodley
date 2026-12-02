import type { SearchResult } from '@stoodley/core';

const r = (type: SearchResult['type'], id: string, title: string, course_id: string, course_name: string, course_color: string, kind: SearchResult['kind'] = null, subtitle: string | null = course_name): SearchResult => ({
  type, id, title, subtitle, course_id, course_name, course_color, kind,
});

const BIO = ['c-bio', 'Biology 101', 'green'] as const;
const CALC = ['c-calc', 'Calculus I', 'blue'] as const;
const PSYC = ['c-psyc', 'Intro to Psychology', 'pink'] as const;
const HIST = ['c-hist', 'World History', 'coral'] as const;

/** Small static library the demo search filters over (case-insensitive substring on title / course). */
const LIBRARY: SearchResult[] = [
  r('course', 'c-bio', 'Biology 101', ...BIO, null, 'BIO 101'),
  r('course', 'c-calc', 'Calculus I', ...CALC, null, 'MATH 151'),
  r('course', 'c-psyc', 'Intro to Psychology', ...PSYC, null, 'PSYC 110'),
  r('course', 'c-hist', 'World History', ...HIST, null, 'HIST 120'),
  r('study_set', 'set-krebs', 'Cellular Respiration', ...BIO, 'flashcards'),
  r('study_set', 'set-bio-quiz', 'Krebs cycle quiz', ...BIO, 'quiz'),
  r('study_set', 'set-bio-notes', 'Photosynthesis notes', ...BIO, 'notes'),
  r('study_set', 'set-deriv', 'Derivative rules', ...CALC, 'quiz'),
  r('study_set', 'set-limits', 'Limits & continuity', ...CALC, 'written_test'),
  r('study_set', 'set-wm', 'Working memory', ...PSYC, 'lesson'),
  r('material', 'm-1', 'Lecture 12 – Cellular Respiration', ...BIO, 'pdf'),
  r('material', 'm-3', 'Lecture recording · Nov 30', ...BIO, 'recording'),
  r('material', 'm-4', 'Krebs Cycle in 9 Minutes', ...BIO, 'video'),
  r('material', 'm-5', 'Ch. 9 – Photosynthesis (textbook)', ...BIO, 'pdf'),
  r('material', 'm-c1', 'Biomechanics reading', ...HIST, 'pdf'),
  r('topic', 't-bio-1', 'Biochemistry basics', ...BIO, null),
  r('topic', 't-bio-2', 'Cell biology', ...BIO, null),
  r('topic', 't-calc-1', 'Integration by parts', ...CALC, null),
];

export function demoSearch(q: string): SearchResult[] {
  const term = q.trim().toLowerCase();
  if (term.length < 2) return [];
  return LIBRARY.filter((x) => x.title.toLowerCase().includes(term) || x.course_name.toLowerCase().includes(term));
}
