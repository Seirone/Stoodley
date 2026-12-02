import type { Exam, PlanInsights, Progress, StudyPlan, StudySession } from '@stoodley/core';

import { DEMO_USER } from '@/lib/demo';

import { addDays, dayKey, parseDay } from './lib';

const stamp = '2026-11-01T09:00:00.000Z';

function session(id: string, courseId: string, kind: StudySession['kind'], title: string, minutes: number, day: string, o: Partial<StudySession> = {}): StudySession {
  return {
    id,
    user_id: DEMO_USER.id,
    course_id: courseId,
    study_set_id: `set-${id}`,
    exam_id: null,
    day,
    start_time: null,
    kind,
    title,
    duration_minutes: minutes,
    done: false,
    done_at: null,
    is_generated: true,
    created_at: stamp,
    updated_at: stamp,
    ...o,
  };
}

const CALC = 'c-calc';
const BIO = 'c-bio';
const PSY = 'c-psyc';
const HIST = 'c-hist';

/** The sample week from the design (Mon Nov 30 to Sun Dec 6, 2026), plus a few sessions in later weeks. */
const SESSIONS: StudySession[] = [
  session('p1', BIO, 'flashcards', 'Glycolysis cards', 15, '2026-11-30', { done: true }),
  session('p2', PSY, 'lesson', 'Lesson part 1', 20, '2026-11-30', { done: true }),
  session('p3', BIO, 'flashcards', 'Krebs flashcards', 15, '2026-12-01', { done: true }),
  session('p4', CALC, 'quiz', 'Derivatives quiz', 10, '2026-12-01', { done: true }),
  session('p5', CALC, 'written_test', 'Written test · Limits', 20, '2026-12-01', { start_time: '17:00:00' }),
  session('p6', PSY, 'lesson', 'Working memory', 20, '2026-12-01'),
  session('p7', CALC, 'quiz', 'Chain rule drill', 25, '2026-12-02'),
  session('p8', BIO, 'podcast', 'ETC podcast', 10, '2026-12-02'),
  session('p9', CALC, 'quiz', 'Related rates quiz', 20, '2026-12-03'),
  session('p10', HIST, 'notes', 'WWI notes review', 15, '2026-12-03'),
  session('p11', BIO, 'written_test', 'Written test · ETC', 20, '2026-12-04'),
  session('p12', PSY, 'flashcards', 'Memory flashcards', 15, '2026-12-04'),
  session('p13', CALC, 'quiz', 'Full mock exam', 60, '2026-12-05'),
  session('p14', CALC, 'quiz', 'Integrals', 30, '2026-12-08'),
  session('p15', BIO, 'flashcards', 'Enzymes', 20, '2026-12-08'),
  session('p16', PSY, 'lesson', 'Memory models', 25, '2026-12-09'),
];

function exam(id: string, courseId: string, name: string, startsAt: string): Exam {
  return { id, user_id: DEMO_USER.id, course_id: courseId, name, starts_at: startsAt, has_time: true, score_percent: null, add_to_planner: true, countdown_reminders: true, created_at: stamp, updated_at: stamp };
}

const EXAMS: Exam[] = [
  exam('e-calc', CALC, 'Final', '2026-12-10T14:00:00'),
  exam('e-bio', BIO, 'Final', '2026-12-14T09:00:00'),
  exam('e-psyc', PSY, 'Final', '2026-12-17T11:00:00'),
  exam('e-hist', HIST, 'Essay exam', '2026-12-19T10:00:00'),
];

export function demoPlannerRange(from: string, to: string): { sessions: StudySession[]; exams: Exam[] } {
  const sessions = SESSIONS.filter((s) => s.day >= from && s.day <= to);
  return { sessions, exams: EXAMS.filter((e) => e.starts_at.slice(0, 10) >= from && e.starts_at.slice(0, 10) <= to) };
}

const insights: PlanInsights = {
  exams: [
    { exam_id: 'e-calc', course_id: CALC, course_name: 'Calculus I', exam_name: 'Final', day: '2026-12-10', days_left: 9 },
    { exam_id: 'e-bio', course_id: BIO, course_name: 'Biology 101', exam_name: 'Final', day: '2026-12-14', days_left: 13 },
    { exam_id: 'e-psyc', course_id: PSY, course_name: 'Psychology', exam_name: 'Final', day: '2026-12-17', days_left: 16 },
    { exam_id: 'e-hist', course_id: HIST, course_name: 'History', exam_name: 'Essay exam', day: '2026-12-19', days_left: 18 },
  ],
  weakest_topic: { topic_id: 'tp3', name: 'Electron transport chain', course_id: BIO, mastery: 0.41, day: '2026-12-04' },
  minutes_by_day: {},
  rest_days: ['2026-12-06'],
  courses_without_material: [],
};

export const demoStudyPlan: StudyPlan = {
  user_id: DEMO_USER.id,
  generated_at: stamp,
  from_day: '2026-11-30',
  horizon_end: '2026-12-19',
  exam_count: 4,
  daily_goal_minutes: 30,
  session_count: SESSIONS.length,
  insights,
  algorithm_version: 1,
  updated_at: stamp,
};

/** Fourteen days ending on the demo "today" (Dec 1): last 7 sum to 400 min and 312 cards, the 7 before to 330 min. */
const MINUTES = [50, 45, 40, 50, 45, 55, 45, 70, 65, 60, 55, 50, 60, 40];
const CARDS = [30, 28, 35, 32, 30, 34, 29, 40, 44, 48, 50, 46, 42, 42];

/** The last `days` days of the demo progress (1..14). */
export function demoProgress(days: number): Progress {
  const end = parseDay('2026-12-01');
  const n = Math.min(14, Math.max(1, days));
  const daily = Array.from({ length: n }, (_, i) => {
    const idx = 14 - n + i;
    return { day: dayKey(addDays(end, idx - 13)), minutes: MINUTES[idx], cards: CARDS[idx] };
  });
  return {
    current_streak: 12,
    best_streak: 19,
    daily,
    total_minutes: daily.reduce((a, d) => a + d.minutes, 0),
    cards_reviewed: daily.reduce((a, d) => a + d.cards, 0),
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
    badges: [],
  };
}
