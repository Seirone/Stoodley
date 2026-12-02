import type { Dashboard } from '@stoodley/core';

import { DEMO_USER } from '@/lib/demo';

const stamp = '2026-12-01T09:00:00.000Z';
const base = { user_id: DEMO_USER.id, status: 'ready' as const, difficulty: 'medium' as const, last_studied_at: stamp, created_at: stamp, best_score_percent: null };

export const demoDashboard: Dashboard = {
  today: '2026-12-01',
  full_name: DEMO_USER.full_name,
  daily_goal_minutes: 30,
  minutes_today: 40,
  current_streak: 12,
  best_streak: 19,
  upcoming_exams: [
    { id: 'e-calc', name: 'Final', starts_at: '2026-12-10T14:00:00', has_time: true, course_id: 'c-calc', course_name: 'Calculus I', course_code: 'MATH 151', course_color: 'blue', readiness: 72 },
    { id: 'e-bio', name: 'Final', starts_at: '2026-12-14T09:00:00', has_time: true, course_id: 'c-bio', course_name: 'Biology 101', course_code: 'BIO 101', course_color: 'green', readiness: 64 },
    { id: 'e-psyc', name: 'Final', starts_at: '2026-12-17T11:00:00', has_time: true, course_id: 'c-psyc', course_name: 'Psych 110', course_code: 'PSYC 110', course_color: 'pink', readiness: 48 },
    { id: 'e-hist', name: 'Essay Exam', starts_at: '2026-12-19T10:00:00', has_time: true, course_id: 'c-hist', course_name: 'Hist 120', course_code: 'HIST 120', course_color: 'coral', readiness: 35 },
  ],
  today_sessions: [
    { id: 's1', kind: 'flashcards', title: 'Cellular Respiration', duration_minutes: 15, done: true, start_time: '15:00:00', created_at: stamp, study_set_id: 'set-krebs', course_id: 'c-bio', course_name: 'Biology 101', course_color: 'green' },
    { id: 's2', kind: 'quiz', title: 'Derivative rules · scored 80%', duration_minutes: 10, done: true, start_time: '15:30:00', created_at: stamp, study_set_id: 'set-deriv', course_id: 'c-calc', course_name: 'Calculus I', course_color: 'blue' },
    { id: 's3', kind: 'written_test', title: 'Limits & continuity', duration_minutes: 20, done: false, start_time: '17:00:00', created_at: stamp, study_set_id: 'set-limits', course_id: 'c-calc', course_name: 'Calculus I', course_color: 'blue' },
    { id: 's4', kind: 'lesson', title: 'Working memory', duration_minutes: 20, done: false, start_time: '19:30:00', created_at: stamp, study_set_id: 'set-wm', course_id: 'c-psyc', course_name: 'Psychology', course_color: 'pink' },
  ],
  continue: [
    { ...base, id: 'set-krebs', course_id: 'c-bio', course_name: 'Biology 101', course_code: 'BIO 101', course_color: 'green', kind: 'flashcards', title: 'Krebs Cycle deck', item_count: 40, progress_count: 18, key_term_count: null, duration_seconds: null },
    { ...base, id: 'set-memory', course_id: 'c-psyc', course_name: 'Psychology', course_code: 'PSYC 110', course_color: 'pink', kind: 'lesson', title: 'How Memory Works', item_count: 5, progress_count: 2, key_term_count: null, duration_seconds: null },
    { ...base, id: 'set-resp', course_id: 'c-bio', course_name: 'Biology 101', course_code: 'BIO 101', course_color: 'green', kind: 'podcast', title: 'Cellular Respiration podcast', item_count: 1, progress_count: 222, key_term_count: null, duration_seconds: 615 },
  ],
};
