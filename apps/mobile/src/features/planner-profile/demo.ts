import type { Entitlement, Exam, Progress, StudySession, Usage } from '@stoodley/core';

import { DEMO_USER } from '@/lib/demo';

export interface CourseLite {
  id: string;
  name: string;
  color: string;
}

export const demoCourses: CourseLite[] = [
  { id: 'course-calc', name: 'Calculus I', color: 'blue' },
  { id: 'course-bio', name: 'Biology 101', color: 'green' },
  { id: 'course-psych', name: 'Intro to Psychology', color: 'pink' },
  { id: 'course-hist', name: 'World History', color: 'coral' },
];

const stamp = '2026-11-01T09:00:00.000Z';

function session(id: string, courseId: string, kind: StudySession['kind'], title: string, minutes: number, start: string, day = '2026-12-01'): StudySession {
  return {
    id,
    user_id: DEMO_USER.id,
    course_id: courseId,
    study_set_id: `set-${id}`,
    exam_id: null,
    day,
    start_time: start,
    kind,
    title,
    duration_minutes: minutes,
    done: false,
    done_at: null,
    is_generated: true,
    created_at: stamp,
    updated_at: stamp,
  };
}

function exam(id: string, courseId: string, name: string, startsAt: string): Exam {
  return {
    id,
    user_id: DEMO_USER.id,
    course_id: courseId,
    name,
    starts_at: startsAt,
    has_time: true,
    score_percent: null,
    add_to_planner: true,
    countdown_reminders: true,
    created_at: stamp,
    updated_at: stamp,
  };
}

/** Mutable in demo mode so adding or checking off a session shows up. */
export const demoPlanner: { sessions: StudySession[]; exams: Exam[] } = {
  sessions: [
    session('s1', 'course-calc', 'quiz', 'Derivative rules', 25, '16:00:00'),
    session('s2', 'course-bio', 'flashcards', 'Krebs cycle', 20, '17:00:00'),
    session('s3', 'course-psych', 'lesson', 'Working memory', 25, '19:30:00'),
    session('s4', 'course-calc', 'quiz', 'Integrals', 30, '16:00:00', '2026-12-03'),
  ],
  exams: [
    exam('e1', 'course-calc', 'Final', '2026-12-10T09:00:00'),
    exam('e2', 'course-bio', 'Final', '2026-12-14T09:00:00'),
    exam('e3', 'course-psych', 'Final', '2026-12-17T09:00:00'),
    exam('e4', 'course-hist', 'Final', '2026-12-19T09:00:00'),
  ],
};

export function demoPlannerMonth(year: number, month: number) {
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  return {
    sessions: demoPlanner.sessions.filter((s) => s.day.startsWith(prefix)),
    exams: demoPlanner.exams.filter((e) => e.starts_at.startsWith(prefix)),
  };
}

const days = ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01'];

export const demoProgress: Progress = {
  current_streak: 12,
  best_streak: 19,
  daily: days.map((day, i) => ({ day, minutes: i === 13 ? 0 : 30 + ((i * 7) % 40), cards: 12 + ((i * 5) % 30) })),
  total_minutes: 2880,
  cards_reviewed: 312,
  cards_mastered: 1240,
  quiz_avg: 86,
  test_avg: 74,
  score_history: [
    { kind: 'quiz', study_set_id: 'q1', finished_at: '2026-10-20T10:00:00Z', score_percent: 62 },
    { kind: 'quiz', study_set_id: 'q2', finished_at: '2026-11-03T10:00:00Z', score_percent: 70 },
    { kind: 'quiz', study_set_id: 'q3', finished_at: '2026-11-10T10:00:00Z', score_percent: 68 },
    { kind: 'quiz', study_set_id: 'q4', finished_at: '2026-11-17T10:00:00Z', score_percent: 78 },
    { kind: 'quiz', study_set_id: 'q5', finished_at: '2026-11-24T10:00:00Z', score_percent: 82 },
    { kind: 'quiz', study_set_id: 'q6', finished_at: '2026-12-01T10:00:00Z', score_percent: 86 },
    { kind: 'written_test', study_set_id: 't1', finished_at: '2026-10-22T10:00:00Z', score_percent: 55 },
    { kind: 'written_test', study_set_id: 't2', finished_at: '2026-11-05T10:00:00Z', score_percent: 60 },
    { kind: 'written_test', study_set_id: 't3', finished_at: '2026-11-15T10:00:00Z', score_percent: 70 },
    { kind: 'written_test', study_set_id: 't4', finished_at: '2026-11-28T10:00:00Z', score_percent: 74 },
  ],
  topic_mastery: [
    { topic_id: 'tp1', name: 'Glycolysis', mastery: 0.92 },
    { topic_id: 'tp2', name: 'Krebs cycle', mastery: 0.64 },
    { topic_id: 'tp3', name: 'Electron transport chain', mastery: 0.41 },
  ],
  badges: [
    { badge: 'streak_7', earned_at: '2026-11-20T10:00:00Z' },
    { badge: 'perfect_quiz', earned_at: '2026-11-22T10:00:00Z' },
    { badge: 'cards_1000', earned_at: '2026-11-28T10:00:00Z' },
  ],
};

export const demoEntitlement: Entitlement = {
  user_id: DEMO_USER.id,
  plan: 'pro',
  billing_period: 'yearly',
  store: 'app_store',
  product_id: 'stoodley_pro_yearly',
  status: 'active',
  current_period_end: '2027-01-12T09:00:00.000Z',
  will_renew: true,
  stripe_customer_id: null,
  stripe_subscription_id: null,
  updated_at: stamp,
  is_trial: false,
};

export const demoUsage: Usage = {
  plan: 'pro',
  billing_period: 'yearly',
  store: 'app_store',
  status: 'active',
  current_period_end: '2027-01-12T09:00:00.000Z',
  will_renew: true,
  is_trial: false,
  metrics: {
    courses: { used: 4, limit: null, period: 'total' },
    uploads: { used: 3, limit: null, period: 'month', month_used: 38 },
    lecture_seconds: { used: 22320, limit: null, period: 'month', month_used: 22320 },
    tutor_messages: { used: 12, limit: null, period: 'day', month_used: 214 },
    podcasts: { used: 1, limit: null, period: 'month', month_used: 9 },
    written_tests: { used: 2, limit: null, period: 'month', month_used: 2 },
    generations: { used: 5, limit: null, period: 'day', month_used: 40 },
  },
};

/** The weekly view: same fixture with the week's study time (6 h 40 m). */
export const demoProgressWeek: Progress = { ...demoProgress, total_minutes: 400 };
