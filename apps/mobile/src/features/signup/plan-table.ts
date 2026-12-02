import { formatLectureTime, type PlanLimit, type UsageMetric } from '@stoodley/core';

export interface PlanRow {
  label: string;
  free: string;
  pro: string;
  /** Pro cell is the green "Included" style. */
  proIncluded?: boolean;
  freeNotIncluded?: boolean;
}

const UNLIMITED = 'Unlimited';

/** Builds the Free vs Pro comparison from plan_limits rows (docs/product-logic.md section 2.1). */
export function buildPlanRows(limits: readonly PlanLimit[]): PlanRow[] {
  const get = (plan: 'free' | 'pro', metric: UsageMetric): number | null | undefined => {
    const row = limits.find((l) => l.plan === plan && l.metric === metric);
    return row ? row.limit_value : undefined;
  };
  const count = (v: number | null | undefined, suffix = ''): string => (v === null ? UNLIMITED : v === undefined ? '-' : `${v}${suffix}`);

  const podcastsFree = get('free', 'podcasts');
  const testsFree = get('free', 'written_tests');
  const lectureFree = get('free', 'lecture_seconds');
  const lecturePro = get('pro', 'lecture_seconds');
  const generationsFree = get('free', 'generations');

  return [
    { label: 'Courses', free: count(get('free', 'courses')), pro: count(get('pro', 'courses')) },
    { label: 'Uploads / month', free: count(get('free', 'uploads')), pro: count(get('pro', 'uploads')) },
    { label: 'Flashcards & quizzes', free: generationsFree === null ? UNLIMITED : 'Basic', pro: UNLIMITED },
    { label: 'AI Tutor chat', free: count(get('free', 'tutor_messages'), ' / day'), pro: count(get('pro', 'tutor_messages')) },
    {
      label: 'Podcasts & written tests',
      free: podcastsFree === 0 && testsFree === 0 ? '\u2014' : 'Limited',
      freeNotIncluded: podcastsFree === 0 && testsFree === 0,
      pro: 'Included',
      proIncluded: true,
    },
    {
      label: 'Lecture recording',
      free: typeof lectureFree === 'number' ? formatLectureTime(lectureFree) : '-',
      pro: lecturePro === null ? UNLIMITED : typeof lecturePro === 'number' ? formatLectureTime(lecturePro) : UNLIMITED,
    },
  ];
}
