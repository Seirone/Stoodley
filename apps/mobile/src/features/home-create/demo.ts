import type { CourseOverview, Dashboard, NotificationSettings, Topic, Usage, UsageMetric } from '@stoodley/core';

import { DEMO_NOW, DEMO_USER, demoProfile } from '@/lib/demo';

import type { BatchJob, RecentFile } from './types';

const COURSE_CALC = '00000000-0000-4000-8000-0000000000c1';
const COURSE_BIO = '00000000-0000-4000-8000-0000000000c2';
const COURSE_PSY = '00000000-0000-4000-8000-0000000000c3';
const SET_KREBS = '00000000-0000-4000-8000-0000000000d1';
const iso = (d: Date) => d.toISOString();

export const demoDashboard: Dashboard = {
  today: '2026-12-01',
  full_name: DEMO_USER.full_name,
  daily_goal_minutes: 30,
  minutes_today: 25,
  current_streak: 12,
  best_streak: 14,
  upcoming_exams: [
    { id: 'e1', name: 'Final', starts_at: '2026-12-10T14:00:00', has_time: true, course_id: COURSE_CALC, course_name: 'Calculus I', course_code: 'MATH 101', course_color: 'violet', readiness: 72 },
    { id: 'e2', name: 'Final', starts_at: '2026-12-14T09:00:00', has_time: true, course_id: COURSE_BIO, course_name: 'Biology 101', course_code: 'BIO 101', course_color: 'green', readiness: 64 },
    { id: 'e3', name: 'Final', starts_at: '2026-12-17T09:00:00', has_time: false, course_id: COURSE_PSY, course_name: 'Psych 110', course_code: 'PSY 110', course_color: 'pink', readiness: 41 },
  ],
  today_sessions: [
    { id: 's1', kind: 'flashcards', title: 'Cellular Respiration', duration_minutes: 15, done: true, start_time: null, created_at: iso(DEMO_NOW), study_set_id: SET_KREBS, course_id: COURSE_BIO, course_name: 'Biology 101', course_color: 'green' },
    { id: 's2', kind: 'quiz', title: 'Derivative rules', duration_minutes: 10, done: true, start_time: null, created_at: iso(DEMO_NOW), study_set_id: 'q1', course_id: COURSE_CALC, course_name: 'Calculus I', course_color: 'violet' },
    { id: 's3', kind: 'written_test', title: 'Limits & continuity', duration_minutes: 20, done: false, start_time: null, created_at: iso(DEMO_NOW), study_set_id: 't1', course_id: COURSE_CALC, course_name: 'Calculus I', course_color: 'violet' },
    { id: 's4', kind: 'lesson', title: 'Memory models', duration_minutes: 20, done: false, start_time: null, created_at: iso(DEMO_NOW), study_set_id: 'l1', course_id: COURSE_PSY, course_name: 'Psych 110', course_color: 'pink' },
  ],
  continue: [
    {
      id: SET_KREBS,
      user_id: DEMO_USER.id,
      course_id: COURSE_BIO,
      course_name: 'Biology 101',
      course_code: 'BIO 101',
      course_color: 'pink',
      kind: 'flashcards',
      status: 'ready',
      title: 'Krebs Cycle deck',
      difficulty: 'medium',
      item_count: 40,
      last_studied_at: iso(DEMO_NOW),
      created_at: iso(DEMO_NOW),
      progress_count: 18,
      best_score_percent: null,
      key_term_count: null,
      duration_seconds: null,
    },
  ],
};

const baseCourse = { user_id: DEMO_USER.id, is_archived: false, created_at: iso(DEMO_NOW), updated_at: iso(DEMO_NOW), instructor: null, term: null, next_exam_id: null, next_exam_name: null, next_exam_at: null, next_exam_has_time: null };
export const demoCourses: CourseOverview[] = [
  { ...baseCourse, id: COURSE_BIO, name: 'Biology 101', code: 'BIO 101', color: 'green', mastery: 64, material_count: 6, study_set_count: 4 },
  { ...baseCourse, id: COURSE_CALC, name: 'Calculus I', code: 'MATH 101', color: 'violet', mastery: 72, material_count: 4, study_set_count: 3 },
  { ...baseCourse, id: COURSE_PSY, name: 'Psych 110', code: 'PSY 110', color: 'pink', mastery: 41, material_count: 2, study_set_count: 1 },
];

export const demoRecentFiles: RecentFile[] = [
  { id: 'f1', name: 'Lecture 12 – Cellular Respiration.pdf', ext: 'PDF', accent: 'pink', meta: '4.2 MB · 46 pages', source: 'library', preselected: true },
  { id: 'f2', name: 'Week 6 Slides – Krebs Cycle.pptx', ext: 'PPT', accent: 'coral', meta: '8.9 MB · 32 slides', source: 'library', preselected: true },
  { id: 'f3', name: 'Lab notes – Enzymes.docx', ext: 'DOC', accent: 'blue', meta: '312 KB · Nov 24', source: 'library' },
  { id: 'f4', name: 'BIO lecture Nov 30.m4a', ext: 'M4A', accent: 'green', meta: '48 MB · 51 min', source: 'library' },
];

const topic = (id: string, name: string): Topic => ({ id, user_id: DEMO_USER.id, course_id: COURSE_BIO, name, mastery: 50, created_at: iso(DEMO_NOW), updated_at: iso(DEMO_NOW) });
export const demoTopics: Topic[] = [topic('t1', 'Glycolysis'), topic('t2', 'Krebs cycle'), topic('t3', 'ETC'), topic('t4', 'Fermentation')];

const metrics = (['courses', 'uploads', 'lecture_seconds', 'tutor_messages', 'podcasts', 'written_tests', 'generations'] as UsageMetric[]).reduce(
  (acc, m) => ({ ...acc, [m]: { used: 0, limit: null, period: 'month' as const } }),
  {} as Usage['metrics'],
);
/** Demo learner is on Pro so no option is locked. */
export const demoUsage: Usage = { plan: 'pro', billing_period: 'yearly', store: null, status: 'active', current_period_end: null, will_renew: true, metrics };

export const demoNotificationSettings: NotificationSettings = {
  notify_daily_reminder: demoProfile.notify_daily_reminder,
  daily_reminder_time: demoProfile.daily_reminder_time,
  notify_exam_countdown: demoProfile.notify_exam_countdown,
  notify_streak_at_risk: demoProfile.notify_streak_at_risk,
  notify_study_set_ready: demoProfile.notify_study_set_ready,
  quiet_hours_start: demoProfile.quiet_hours_start,
  quiet_hours_end: demoProfile.quiet_hours_end,
  timezone: demoProfile.timezone,
};

/** Starting state of the demo Processing screen: notes done, flashcards at 64%, quiz waiting. */
export const demoBatchJobs: BatchJob[] = [
  { job_id: 'j1', kind: 'notes', status: 'succeeded', progress: 100 },
  { job_id: 'j2', kind: 'flashcards', status: 'running', progress: 64 },
  { job_id: 'j3', kind: 'quiz', status: 'queued', progress: 0 },
];
