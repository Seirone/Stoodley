/**
 * The 14-badge catalogue (docs/product-logic.md section 8). Keys match `user_badges.badge` and are awarded
 * server-side only (SQL triggers / RPCs in migrations 20261201000400 and 20261203000300).
 * Owner: engagement builder (C). The KEYS are frozen (SQL awards them); names, icons and copy may be tuned.
 *
 * `fromDesign: true` = shown in design/PlannerProfile.dc.html (Profile > Badges). The other ten are proposals
 * (the design only says "All 14"); see the open questions in the doc.
 */
export const BADGE_KEYS = [
  'first_upload',
  'first_study_set',
  'streak_3',
  'streak_7',
  'streak_30',
  'cards_100',
  'cards_1000',
  'perfect_quiz',
  'quiz_ace',
  'night_owl',
  'early_bird',
  'lecture_recorder',
  'goal_getter',
  'exam_ready',
] as const;
export type BadgeKey = (typeof BADGE_KEYS)[number];

export interface BadgeDefinition {
  key: BadgeKey;
  name: string;
  /** Icon hint for packages/tokens / the apps' icon set. */
  icon: string;
  description: string;
  fromDesign: boolean;
}

export const BADGE_CATALOGUE: readonly BadgeDefinition[] = [
  { key: 'first_upload', name: 'First upload', icon: 'upload', description: 'Add your first study material.', fromDesign: false },
  { key: 'first_study_set', name: 'Study kit ready', icon: 'sparkles', description: 'Generate your first study set.', fromDesign: false },
  { key: 'streak_3', name: '3-day streak', icon: 'flame', description: 'Study three days in a row.', fromDesign: false },
  { key: 'streak_7', name: '7-day streak', icon: 'flame', description: 'Study seven days in a row.', fromDesign: true },
  { key: 'streak_30', name: '30-day streak', icon: 'flame', description: 'Study thirty days in a row.', fromDesign: false },
  { key: 'cards_100', name: '100 cards', icon: 'cards', description: 'Review 100 flashcards.', fromDesign: false },
  { key: 'cards_1000', name: '1K cards', icon: 'cards', description: 'Review 1,000 flashcards.', fromDesign: true },
  { key: 'perfect_quiz', name: 'Perfect quiz', icon: 'target', description: 'Score 100% on a practice quiz.', fromDesign: true },
  { key: 'quiz_ace', name: 'Quiz ace', icon: 'medal', description: 'Finish 10 practice quizzes.', fromDesign: false },
  { key: 'night_owl', name: 'Night owl', icon: 'moon', description: 'Study between 10 PM and 4 AM.', fromDesign: true },
  { key: 'early_bird', name: 'Early bird', icon: 'sun', description: 'Study between 5 AM and 7 AM.', fromDesign: false },
  { key: 'lecture_recorder', name: 'Lecture recorder', icon: 'mic', description: 'Record a live lecture.', fromDesign: false },
  { key: 'goal_getter', name: 'Goal getter', icon: 'check-circle', description: 'Hit your daily study goal on 7 days.', fromDesign: false },
  { key: 'exam_ready', name: 'Exam ready', icon: 'trophy', description: 'Reach 90% mastery in a course.', fromDesign: false },
];

export function badgeDefinition(key: string): BadgeDefinition | undefined {
  return BADGE_CATALOGUE.find((b) => b.key === key);
}
