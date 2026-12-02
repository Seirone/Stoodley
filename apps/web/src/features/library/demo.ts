import type { MediaMaterial, Material, NotesContent, StudySet, StudySetOverview } from '@stoodley/core';

import { DEMO_NOW, DEMO_USER } from '@/lib/demo';

import { DEMO_LECTURE_ID, DEMO_YT_FAILED_ID, DEMO_YT_ID, DEMO_YT_PROCESSING_ID, DEMO_YT_URL } from '../lectures/demo';

const hoursAgo = (h: number) => new Date(DEMO_NOW.getTime() - h * 3600_000).toISOString();
const daysAgo = (d: number) => hoursAgo(d * 24);

const BIO = { course_id: 'c-bio', course_name: 'Biology 101', course_code: 'BIO 101', course_color: 'green' };
const CALC = { course_id: 'c-calc', course_name: 'Calculus I', course_code: 'MATH 151', course_color: 'blue' };
const PSY = { course_id: 'c-psyc', course_name: 'Intro to Psychology', course_code: 'PSYC 110', course_color: 'pink' };
const HIST = { course_id: 'c-hist', course_name: 'World History', course_code: 'HIST 120', course_color: 'coral' };

type Course = typeof BIO;
function set(id: string, kind: StudySetOverview['kind'], title: string, course: Course, p: Partial<StudySetOverview> = {}): StudySetOverview {
  return {
    id,
    user_id: DEMO_USER.id,
    kind,
    title,
    status: 'ready',
    difficulty: 'medium',
    item_count: 0,
    progress_count: null,
    best_score_percent: null,
    key_term_count: null,
    duration_seconds: null,
    last_studied_at: null,
    created_at: hoursAgo(5),
    ...course,
    ...p,
  };
}

function media(id: string, kind: MediaMaterial['kind'], title: string, course: Course, p: Partial<MediaMaterial> = {}): MediaMaterial {
  return {
    id,
    user_id: DEMO_USER.id,
    kind,
    status: 'ready',
    title,
    source_url: null,
    storage_path: null,
    mime_type: null,
    size_bytes: null,
    page_count: null,
    duration_seconds: null,
    recorded_at: null,
    progress: 1,
    error: null,
    processed_at: hoursAgo(5),
    created_at: hoursAgo(5),
    updated_at: hoursAgo(5),
    course_is_archived: false,
    ...course,
    ...p,
  };
}

/** Videos: a ready YouTube link, one processing, one failed (no_captions), plus a recording. */
export const demoMedia: MediaMaterial[] = [
  media(DEMO_YT_PROCESSING_ID, 'video', 'Glycolysis Explained Step by Step', BIO, { status: 'processing', progress: 0.4, processed_at: null, created_at: hoursAgo(1), source_url: 'https://www.youtube.com/watch?v=Zq3vN8tRb1Y' }),
  media(DEMO_LECTURE_ID, 'recording', 'Lecture 14 – Related Rates', CALC, { duration_seconds: 3130, created_at: hoursAgo(20) }),
  media(DEMO_YT_ID, 'video', 'The Krebs Cycle in 9 Minutes', BIO, { duration_seconds: 552, created_at: daysAgo(3), source_url: DEMO_YT_URL }),
  media(DEMO_YT_FAILED_ID, 'video', 'Guest Talk: Mitochondria Q&A', BIO, { status: 'failed', error: 'no_captions', processed_at: null, created_at: daysAgo(2), source_url: 'https://youtu.be/p7LmV2xHd0E' }),
];

export const NOTES_ID = 'set-respiration-notes';

/** Library items from the design plus a few extras so filters and "show more" have something to work with. */
export const demoLibrary: StudySetOverview[] = [
  set('set-krebs', 'flashcards', 'Krebs Cycle', BIO, { item_count: 40, progress_count: 18, last_studied_at: hoursAgo(2) }),
  set(NOTES_ID, 'notes', 'Cellular Respiration', BIO, { item_count: 4, key_term_count: 12, created_at: hoursAgo(3) }),
  set('set-derivatives', 'quiz', 'Derivative Rules', CALC, { item_count: 15, best_score_percent: 80, last_studied_at: hoursAgo(26) }),
  set('set-podcast', 'podcast', 'Cellular Respiration, Explained', BIO, { item_count: 1, duration_seconds: 615, created_at: hoursAgo(4) }),
  set('set-etc-test', 'written_test', 'Electron Transport Chain', BIO, { item_count: 5, best_score_percent: 74, last_studied_at: daysAgo(3) }),
  set('set-memory', 'lesson', 'How Memory Works', PSY, { item_count: 5, progress_count: 2, last_studied_at: daysAgo(2) }),
  set('set-conditioning', 'flashcards', 'Classical Conditioning', PSY, { item_count: 28, progress_count: 23, last_studied_at: daysAgo(4) }),
  set('set-ww1', 'notes', 'Causes of World War I', HIST, { item_count: 5, key_term_count: 18, created_at: daysAgo(5) }),
  set('set-limits', 'quiz', 'Limits & Continuity', CALC, { item_count: 10, best_score_percent: 100, last_studied_at: daysAgo(6) }),
  set('set-chain-rule', 'flashcards', 'Chain Rule Drills', CALC, { item_count: 24, progress_count: 6, last_studied_at: daysAgo(7) }),
  set('set-treaty', 'quiz', 'Treaty of Versailles', HIST, { item_count: 12, best_score_percent: 66, last_studied_at: daysAgo(8) }),
];

export interface NotesData {
  set: StudySet;
  content: NotesContent;
  courseId: string;
  courseName: string;
  source: Pick<Material, 'title' | 'page_count'> | null;
}

export const demoNotes: NotesData = {
  set: {
    id: NOTES_ID,
    user_id: DEMO_USER.id,
    course_id: BIO.course_id,
    kind: 'notes',
    status: 'ready',
    title: 'Cellular Respiration',
    difficulty: 'medium',
    settings: {},
    content: null,
    item_count: 4,
    error: null,
    last_studied_at: hoursAgo(3),
    created_at: hoursAgo(3),
    updated_at: hoursAgo(3),
  },
  courseId: BIO.course_id,
  courseName: BIO.course_name,
  source: { title: 'Lecture 12 – Cellular Respiration', page_count: 46 },
  content: {
    summary:
      'Cells break down glucose to make ATP in three stages: glycolysis in the cytoplasm, the Krebs cycle in the mitochondrial matrix, and the electron transport chain on the inner mitochondrial membrane. Oxygen is the final electron acceptor; without it, cells fall back on fermentation.',
    key_points: [
      'Glycolysis nets 2 ATP and 2 NADH per glucose, with no oxygen needed.',
      'Each turn of the Krebs cycle yields 3 NADH, 1 FADH₂ and 1 ATP; it turns twice per glucose.',
      'The electron transport chain produces about 26–28 ATP by oxidative phosphorylation.',
    ],
    sections: [
      { title: '4.2 Glycolysis', body: 'Glycolysis is the first stage of cellular respiration and occurs in the cytoplasm. One molecule of glucose (6C) is split into two molecules of pyruvate (3C). The investment phase consumes 2 ATP; the payoff phase produces 4 ATP and 2 NADH, giving a net gain of 2 ATP per glucose. It does not require oxygen.', page: 14 },
      { title: 'Pyruvate oxidation', body: 'Pyruvate enters the mitochondrion and is converted to acetyl-CoA, releasing CO₂ and NADH.', page: 17 },
      { title: 'Krebs cycle', body: 'Acetyl-CoA is oxidised in the matrix, producing NADH, FADH₂, ATP and CO₂.', page: 19 },
      { title: 'Electron transport chain', body: 'NADH and FADH₂ pass electrons along the inner membrane; the proton gradient drives ATP synthase.', page: 22, exam_hint: 'Know where oxygen acts.' },
    ],
    key_terms: [
      { term: 'ATP', definition: 'Energy currency of the cell.' },
      { term: 'NADH', definition: 'Electron carrier feeding the ETC.' },
      { term: 'Pyruvate', definition: '3-carbon product of glycolysis.' },
      { term: 'Acetyl-CoA', definition: '2-carbon molecule that enters the Krebs cycle.' },
      { term: 'FADH₂', definition: 'Electron carrier that donates to the electron transport chain.' },
      { term: 'Matrix', definition: 'Inner compartment of the mitochondrion where the Krebs cycle runs.' },
    ],
  },
};
