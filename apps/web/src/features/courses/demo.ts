import type { CourseOverview, Exam, Material, MaterialWithTranscript, Progress, StudySetOverview } from '@stoodley/core';

import { DEMO_USER } from '@/lib/demo';

const uid = DEMO_USER.id;
const created = '2026-11-01T09:00:00.000Z';

function course(p: Partial<CourseOverview> & Pick<CourseOverview, 'id' | 'name' | 'color'>): CourseOverview {
  return {
    user_id: uid,
    code: null,
    instructor: null,
    term: 'Fall 2026',
    is_archived: false,
    mastery: 0,
    created_at: created,
    updated_at: created,
    material_count: 0,
    study_set_count: 0,
    next_exam_id: null,
    next_exam_name: null,
    next_exam_at: null,
    next_exam_has_time: null,
    ...p,
  };
}

export const demoCourseList: CourseOverview[] = [
  course({ id: 'c-calc', name: 'Calculus I', code: 'MATH 151', instructor: 'Prof. Okafor', color: 'blue', mastery: 72, material_count: 14, study_set_count: 9, next_exam_id: 'e-calc', next_exam_name: 'Final exam', next_exam_at: '2026-12-10T09:00:00', next_exam_has_time: true }),
  course({ id: 'c-bio', name: 'Biology 101', code: 'BIO 101', instructor: 'Dr. Alvarez', color: 'green', mastery: 64, material_count: 12, study_set_count: 11, next_exam_id: 'e-bio', next_exam_name: 'Final exam', next_exam_at: '2026-12-14T09:00:00', next_exam_has_time: true }),
  course({ id: 'c-psyc', name: 'Intro to Psychology', code: 'PSYC 110', instructor: 'Dr. Chen', color: 'pink', mastery: 48, next_exam_id: 'e-psyc', next_exam_name: 'Final exam', next_exam_at: '2026-12-17T09:00:00', next_exam_has_time: true }),
  course({ id: 'c-hist', name: 'World History', code: 'HIST 120', instructor: 'Prof. Martin', color: 'coral', next_exam_id: 'e-hist', next_exam_name: 'Final exam', next_exam_at: '2026-12-19T09:00:00', next_exam_has_time: true }),
  course({ id: 'c-chem', name: 'Organic Chemistry', code: 'CHEM 210', instructor: 'Dr. Rao', color: 'teal', term: 'Spring 2026', is_archived: true, mastery: 91 }),
  course({ id: 'c-econ', name: 'Microeconomics', code: 'ECON 101', instructor: 'Prof. Lind', color: 'amber', term: 'Spring 2026', is_archived: true, mastery: 85 }),
  course({ id: 'c-stat', name: 'Statistics', code: 'STAT 200', instructor: 'Dr. Park', color: 'violet', term: 'Spring 2026', is_archived: true, mastery: 78 }),
];

const exam = (p: Partial<Exam> & Pick<Exam, 'id' | 'course_id' | 'starts_at'>): Exam => ({
  user_id: uid,
  name: 'Final exam',
  has_time: true,
  score_percent: null,
  add_to_planner: true,
  countdown_reminders: true,
  created_at: created,
  updated_at: created,
  ...p,
});

export const demoExams: Exam[] = [
  exam({ id: 'e-bio', course_id: 'c-bio', starts_at: '2026-12-14T09:00:00' }),
  exam({ id: 'e-bio-mid', course_id: 'c-bio', name: 'Midterm', starts_at: '2026-10-22T09:00:00', score_percent: 84 }),
  exam({ id: 'e-calc', course_id: 'c-calc', starts_at: '2026-12-10T09:00:00' }),
  exam({ id: 'e-psyc', course_id: 'c-psyc', starts_at: '2026-12-17T09:00:00' }),
  exam({ id: 'e-hist', course_id: 'c-hist', starts_at: '2026-12-19T09:00:00' }),
];

export function demoCourseDetail(id: string): CourseOverview & { exams: Exam[] } {
  const c = demoCourseList.find((x) => x.id === id) ?? demoCourseList[1];
  return { ...c, exams: demoExams.filter((e) => e.course_id === c.id) };
}

const set = (i: number, kind: StudySetOverview['kind'], p: Partial<StudySetOverview> = {}): StudySetOverview => ({
  id: `s-${kind}-${i}`,
  user_id: uid,
  course_id: 'c-bio',
  course_name: 'Biology 101',
  course_code: 'BIO 101',
  course_color: 'green',
  kind,
  status: 'ready',
  title: `Study set ${i}`,
  difficulty: 'medium',
  item_count: 20,
  last_studied_at: null,
  created_at: created,
  progress_count: null,
  best_score_percent: null,
  key_term_count: null,
  duration_seconds: null,
  ...p,
});

export const demoStudySets: StudySetOverview[] = [
  set(1, 'flashcards'),
  set(2, 'flashcards'),
  set(3, 'flashcards'),
  set(1, 'quiz', { best_score_percent: 80 }),
  set(2, 'quiz', { best_score_percent: 82 }),
  set(3, 'quiz', { best_score_percent: 81 }),
  set(4, 'quiz', { best_score_percent: 81 }),
  ...[1, 2, 3, 4, 5, 6].map((i) => set(i, 'notes')),
  set(1, 'written_test', { best_score_percent: 72 }),
  set(2, 'written_test', { best_score_percent: 76 }),
  set(1, 'podcast', { duration_seconds: 780 }),
  set(2, 'podcast', { duration_seconds: 900 }),
  set(1, 'lesson', { item_count: 5, progress_count: 2 }),
];

const material = (p: Partial<Material> & Pick<Material, 'id' | 'kind' | 'title'>): Material => ({
  user_id: uid,
  course_id: 'c-bio',
  status: 'ready',
  storage_path: null,
  mime_type: null,
  size_bytes: null,
  page_count: null,
  duration_seconds: null,
  recorded_at: null,
  text_content: null,
  transcript: null,
  progress: 100,
  error: null,
  processed_at: created,
  created_at: '2026-12-01T08:00:00',
  updated_at: created,
  live_token_mints: 0,
  live_token_last_at: null,
  ...p,
});

export const demoMaterials: Material[] = [
  material({ id: 'm-1', kind: 'pdf', title: 'Lecture 12 – Cellular Respiration', page_count: 46 }),
  material({ id: 'm-2', kind: 'slides', title: 'Week 6 Slides – Krebs Cycle', page_count: 32, status: 'processing', progress: 64 }),
  material({ id: 'm-3', kind: 'recording', title: 'Lecture recording · Nov 30', duration_seconds: 3060, created_at: '2026-11-30T10:00:00' }),
  material({ id: 'm-4', kind: 'video', title: 'Krebs Cycle in 9 Minutes', duration_seconds: 552, created_at: '2026-11-29T10:00:00' }),
  material({ id: 'm-5', kind: 'pdf', title: 'Ch. 9 – Photosynthesis (textbook)', page_count: 28, created_at: '2026-11-26T10:00:00' }),
  material({ id: 'm-6', kind: 'image', title: 'Whiteboard – ATP synthase', created_at: '2026-11-24T10:00:00' }),
  material({ id: 'm-7', kind: 'doc', title: 'Lab notes – Enzymes', page_count: 4, created_at: '2026-11-24T09:00:00' }),
  material({ id: 'm-8', kind: 'audio', title: 'Office hours · Nov 20', duration_seconds: 1500, created_at: '2026-11-20T09:00:00' }),
  material({ id: 'm-9', kind: 'pdf', title: 'Ch. 8 – Enzymes', page_count: 24, created_at: '2026-11-18T09:00:00' }),
  material({ id: 'm-10', kind: 'slides', title: 'Week 4 Slides – Membranes', page_count: 28, created_at: '2026-11-15T09:00:00' }),
  material({ id: 'm-11', kind: 'pdf', title: 'Ch. 7 – Cell Structure', page_count: 31, created_at: '2026-11-10T09:00:00' }),
  material({ id: 'm-12', kind: 'text', title: 'My summary – Week 1', created_at: '2026-11-05T09:00:00' }),
];

/** Inline markup understood by the viewer: **bold** and ==highlight==. */
const SAMPLE_TEXT = [
  'Glycolysis is the first stage of cellular respiration and occurs in the ==cytoplasm==. One molecule of glucose (6C) is split into two molecules of pyruvate (3C).',
  '**Energy investment phase:** 2 ATP are consumed to phosphorylate glucose.',
  '**Energy payoff phase:** ==4 ATP and 2 NADH are produced==, giving a net gain of 2 ATP per glucose.',
  'Glycolysis does not require oxygen, so it occurs in both aerobic and anaerobic conditions.',
].join('\n\n');

export function demoMaterialDetail(id: string): MaterialWithTranscript {
  const m = demoMaterials.find((x) => x.id === id) ?? demoMaterials[0];
  return { ...m, transcript: null, text_content: m.text_content ?? SAMPLE_TEXT };
}

/** Per-course progress (topic mastery) for the course hub. */
export const demoCourseProgress: Progress = {
  current_streak: 12,
  best_streak: 21,
  daily: [],
  total_minutes: 400,
  cards_reviewed: 320,
  cards_mastered: 140,
  quiz_avg: 81,
  test_avg: 74,
  score_history: [],
  topic_mastery: [
    { topic_id: 'tp1', name: 'Glycolysis', mastery: 0.92 },
    { topic_id: 'tp2', name: 'Krebs cycle', mastery: 0.64 },
    { topic_id: 'tp3', name: 'Electron transport chain', mastery: 0.41 },
    { topic_id: 'tp4', name: 'Photosynthesis', mastery: 0.58 },
  ],
  badges: [],
};
