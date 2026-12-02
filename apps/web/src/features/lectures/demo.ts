import type { Material } from '@stoodley/core';

import { DEMO_USER } from '@/lib/demo';

import type { LectureRow, MaterialBundle } from './types';

const UID = DEMO_USER.id;
const T0 = '2026-12-01T09:00:00.000Z';
export const DEMO_CALC_ID = '10000000-0000-4000-8000-000000000002';
const DEMO_BIO_ID = '10000000-0000-4000-8000-000000000001';
export const DEMO_LECTURE_ID = '80000000-0000-4000-8000-000000000001';
/** Link fixtures: a ready YouTube link, one still processing and one that failed with no_captions. */
export const DEMO_YT_ID = '80000000-0000-4000-8000-000000000002';
export const DEMO_YT_PROCESSING_ID = '80000000-0000-4000-8000-000000000004';
export const DEMO_YT_FAILED_ID = '80000000-0000-4000-8000-000000000005';
export const DEMO_YT_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';

function material(id: string, courseId: string, kind: Material['kind'], title: string, extra: Partial<Material> = {}): Material {
  return {
    id,
    user_id: UID,
    course_id: courseId,
    kind,
    status: 'ready',
    title,
    storage_path: null,
    mime_type: null,
    size_bytes: null,
    page_count: null,
    duration_seconds: null,
    recorded_at: null,
    text_content: null,
    transcript: null,
    progress: 1,
    error: null,
    processed_at: T0,
    created_at: T0,
    updated_at: T0,
    live_token_mints: 0,
    live_token_last_at: null,
    ...extra,
  } as Material;
}

export const demoLectureBundle: MaterialBundle = {
  material: {
    ...material(DEMO_LECTURE_ID, DEMO_CALC_ID, 'recording', 'Lecture 14 – Related Rates', { duration_seconds: 3130 }),
    transcript: [
      { start: 1720, end: 1862, text: "Here's a classic one. A 10-foot ladder leans against a wall, and the base slides away at 2 feet per second." },
      { start: 1862, end: 1904, text: 'We want dy/dt when the base is 6 feet from the wall. First, the relationship: x² + y² = 100.' },
      { start: 1904, end: 1925, text: 'Remember to differentiate before you plug in numbers. This will be on the exam, I promise.' },
      { start: 1925, end: 2000, text: 'So 2x dx/dt + 2y dy/dt = 0. When x is 6, y is 8…' },
      { start: 2000, end: 2285, text: '…which gives dy/dt = −1.5 feet per second. The top is sliding down.' },
    ],
  },
  course: { id: DEMO_CALC_ID, name: 'Calculus I', color: 'blue' },
  sets: [
    { id: 'a1', kind: 'notes', status: 'ready', item_count: 3, title: 'Lecture 14 notes' },
    { id: 'a2', kind: 'flashcards', status: 'ready', item_count: 24, title: 'Lecture 14 cards' },
    { id: 'a3', kind: 'quiz', status: 'ready', item_count: 10, title: 'Lecture 14 quiz' },
  ],
  notes: {
    summary: 'Related rates link how fast one quantity changes to how fast another changes. Write the relationship, differentiate with respect to time, then substitute.',
    key_points: ['Differentiate before substituting numbers', 'The sliding ladder is the classic worked example', 'Watch units on every rate'],
    sections: [
      {
        title: 'The related-rates method',
        start_seconds: 252,
        body: '- Write an equation relating the changing quantities.\n- Differentiate both sides with respect to time t (implicit differentiation).\n- Substitute known values **after** differentiating, then solve for the unknown rate.',
      },
      {
        title: 'Sliding ladder example',
        start_seconds: 1720,
        body: 'x² + y² = 100\n2x · dx/dt + 2y · dy/dt = 0\ndy/dt = −(6 · 2) / 8 = −1.5 ft/s',
      },
      {
        title: 'Expanding circle',
        start_seconds: 2285,
        body: '- A = πr², so dA/dt = 2πr · dr/dt.\n- Watch units: the area rate is in square units per second.',
      },
    ],
    key_terms: [
      { term: 'Related rates', definition: 'Problems where several quantities change with time and are linked by one equation.' },
      { term: 'Implicit differentiation', definition: 'Differentiating an equation in several variables with respect to one of them, here t.' },
    ],
  },
  bookmarks: [
    { id: 'b1', user_id: UID, material_id: DEMO_LECTURE_ID, at_seconds: 1904, label: 'Exam hint from Prof. Okafor', created_at: T0 },
    { id: 'b2', user_id: UID, material_id: DEMO_LECTURE_ID, at_seconds: 100, label: 'Revisit units', created_at: T0 },
  ],
  cards: [
    { id: 'c1', front: 'What is the first step in a related rates problem?', back: 'Write an equation relating the changing quantities.' },
    { id: 'c2', front: 'When do you substitute known values?', back: 'After differentiating, never before.' },
    { id: 'c3', front: 'dA/dt for a circle?', back: '2πr · dr/dt' },
  ],
  audioUrl: null,
  startSeconds: 1904,
  startSpeed: 1.5,
};

const BIO_COURSE = { id: DEMO_BIO_ID, name: 'Biology 101', color: 'green' };
const demoYoutube = material(DEMO_YT_ID, DEMO_BIO_ID, 'video', 'The Krebs Cycle in 9 Minutes', { duration_seconds: 552, created_at: '2026-11-28T09:00:00.000Z', source_url: DEMO_YT_URL });
const demoYoutubeProcessing = material(DEMO_YT_PROCESSING_ID, DEMO_BIO_ID, 'video', 'Glycolysis Explained Step by Step', {
  status: 'processing',
  progress: 0.4,
  processed_at: null,
  created_at: '2026-12-01T08:40:00.000Z',
  source_url: 'https://www.youtube.com/watch?v=Zq3vN8tRb1Y',
});
const demoYoutubeFailed = material(DEMO_YT_FAILED_ID, DEMO_BIO_ID, 'video', 'Guest Talk: Mitochondria Q&A', {
  status: 'failed',
  error: 'no_captions',
  processed_at: null,
  created_at: '2026-11-30T15:00:00.000Z',
  source_url: 'https://youtu.be/p7LmV2xHd0E',
});

export const demoYoutubeBundle: MaterialBundle = {
  material: {
    ...demoYoutube,
    transcript: [
      { start: 0, end: 48, text: 'The Krebs cycle takes place in the mitochondrial matrix and finishes the breakdown of glucose that glycolysis started.' },
      { start: 48, end: 130, text: 'Acetyl-CoA joins oxaloacetate to make citrate, and the cycle runs through eight enzyme-catalysed steps.' },
      { start: 130, end: 262, text: 'Each turn releases two CO2 molecules and captures energy as 3 NADH, 1 FADH2 and 1 ATP.' },
      { start: 262, end: 410, text: 'Because one glucose gives two acetyl-CoA, the cycle turns twice per glucose.' },
      { start: 410, end: 552, text: 'The carriers then deliver their electrons to the electron transport chain, where most of the ATP is made.' },
    ],
  },
  course: BIO_COURSE,
  sets: [
    { id: 'y1', kind: 'notes', status: 'ready', item_count: 3, title: 'Krebs Cycle notes' },
    { id: 'y2', kind: 'flashcards', status: 'ready', item_count: 18, title: 'Krebs Cycle cards' },
  ],
  notes: {
    summary: 'The Krebs cycle oxidises acetyl-CoA in the mitochondrial matrix, producing NADH, FADH2, ATP and CO2 for the electron transport chain.',
    key_points: ['Runs twice per glucose', 'Each turn: 3 NADH, 1 FADH2, 1 ATP', 'Feeds the electron transport chain'],
    sections: [
      { title: 'Where and why', start_seconds: 0, body: '- Takes place in the mitochondrial matrix.\n- Finishes the breakdown of glucose started in glycolysis.' },
      { title: 'One turn of the cycle', start_seconds: 130, body: '- Releases 2 CO2.\n- Captures energy as **3 NADH**, **1 FADH2** and **1 ATP**.' },
      { title: 'Handing off to the ETC', start_seconds: 410, body: '- NADH and FADH2 deliver electrons to the electron transport chain.' },
    ],
    key_terms: [{ term: 'Acetyl-CoA', definition: 'Two-carbon molecule that enters the cycle.' }],
  },
  bookmarks: [],
  cards: [
    { id: 'yc1', front: 'Where does the Krebs cycle occur?', back: 'In the mitochondrial matrix.' },
    { id: 'yc2', front: 'Products of one turn?', back: '3 NADH, 1 FADH2, 1 ATP and 2 CO2.' },
  ],
  audioUrl: null,
  startSeconds: 0,
  startSpeed: 1,
};

/** The bundle for a lecture id in demo mode; unknown ids get the default recording. */
export function demoBundleFor(id: string): MaterialBundle {
  if (id === DEMO_YT_ID) return demoYoutubeBundle;
  if (id === DEMO_YT_PROCESSING_ID || id === DEMO_YT_FAILED_ID) {
    const m = id === DEMO_YT_FAILED_ID ? demoYoutubeFailed : demoYoutubeProcessing;
    return { ...demoYoutubeBundle, material: { ...m, transcript: null }, sets: [], notes: null, cards: [], bookmarks: [] };
  }
  return demoLectureBundle;
}

export const demoLectureRows: LectureRow[] = [
  { material: demoLectureBundle.material, course: demoLectureBundle.course },
  {
    material: demoYoutube,
    course: BIO_COURSE,
  },
  { material: demoYoutubeProcessing, course: BIO_COURSE },
  { material: demoYoutubeFailed, course: BIO_COURSE },
  {
    material: material('80000000-0000-4000-8000-000000000003', DEMO_CALC_ID, 'audio', 'Lecture 13 – Implicit Differentiation', { duration_seconds: 2860, created_at: '2026-11-24T09:00:00.000Z' }),
    course: { id: DEMO_CALC_ID, name: 'Calculus I', color: 'blue' },
  },
];

/** Course choices for the Record button on the list page. */
export const demoCourseChoices = demoLectureRows.map((r) => r.course).filter((c, i, a) => a.findIndex((x) => x.id === c.id) === i);
