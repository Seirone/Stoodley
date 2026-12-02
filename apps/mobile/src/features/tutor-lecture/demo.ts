import type {
  CourseOverview,
  Exam,
  LessonPart,
  Material,
  MaterialBookmark,
  MaterialWithTranscript,
  NotesContent,
  Podcast,
  StudySet,
  Topic,
  TutorMessage,
} from '@stoodley/core';

import { DEMO_USER } from '@/lib/demo';

/** Typed fixtures for the tutor, podcast, lecture and video screens. Sample values follow the design specs. */

const UID = DEMO_USER.id;
const T0 = '2026-12-01T09:00:00.000Z';

export const DEMO_PSYCH_ID = '10000000-0000-4000-8000-000000000003';
export const DEMO_BIO_ID = '10000000-0000-4000-8000-000000000001';
export const DEMO_CALC_ID = '10000000-0000-4000-8000-000000000002';

function course(id: string, name: string, code: string, color: string, materials: number): CourseOverview {
  return {
    id,
    user_id: UID,
    name,
    code,
    instructor: null,
    color,
    term: null,
    is_archived: false,
    mastery: 0.6,
    created_at: T0,
    updated_at: T0,
    material_count: materials,
    study_set_count: 4,
    next_exam_id: null,
    next_exam_name: null,
    next_exam_at: null,
    next_exam_has_time: null,
  };
}

export const demoCourses: CourseOverview[] = [
  course(DEMO_BIO_ID, 'Biology 101', 'BIO 101', 'green', 6),
  course(DEMO_CALC_ID, 'Calculus I', 'MATH 101', 'blue', 5),
  course(DEMO_PSYCH_ID, 'Intro to Psychology', 'PSY 101', 'pink', 4),
];

export function demoCourseById(id: string | undefined): CourseOverview & { exams: Exam[] } {
  const found = demoCourses.find((c) => c.id === id) ?? demoCourses[2]!;
  return { ...found, exams: [] };
}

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
  };
}

function studySet(id: string, courseId: string, kind: StudySet['kind'], title: string, items: number): StudySet {
  return {
    id,
    user_id: UID,
    course_id: courseId,
    kind,
    status: 'ready',
    title,
    difficulty: null,
    settings: {},
    content: null,
    item_count: items,
    error: null,
    last_studied_at: null,
    created_at: T0,
    updated_at: T0,
  };
}

/* ---------- lesson (30, 31) ---------- */

export const DEMO_LESSON_ID = '30000000-0000-4000-8000-000000000001';

function part(position: number, title: string, subtitle: string, minutes: number, done: boolean, content: LessonPart['content']): LessonPart {
  return {
    id: `20000000-0000-4000-8000-00000000000${position}`,
    user_id: UID,
    study_set_id: DEMO_LESSON_ID,
    position,
    title,
    subtitle,
    est_minutes: minutes,
    content,
    completed_at: done ? T0 : null,
    created_at: T0,
  };
}

const multiStore: LessonPart['content'] = {
  blocks: [
    {
      type: 'paragraph',
      text: 'Memory moves through three separate stores. Information only moves forward if you pay attention to it or rehearse it.',
    },
    {
      type: 'diagram',
      boxes: [
        { title: 'Sensory', sub: '< 1 sec' },
        { title: 'Short-term', sub: '~20 sec · 7±2' },
        { title: 'Long-term', sub: 'unlimited' },
      ],
      captions: ['attention →', 'rehearsal →'],
    },
  ],
  exam_tip: 'Dr. Chen said in lecture 7 to know one strength and one criticism of this model.',
  quick_check: { question: 'What moves info from STM to LTM?', options: ['Rehearsal', 'Sensory input'], answer_index: 0 },
};

const plainPart = (text: string): LessonPart['content'] => ({ blocks: [{ type: 'paragraph', text }] });

export const demoLesson: { set: StudySet; parts: LessonPart[]; percent: number } = {
  set: studySet(DEMO_LESSON_ID, DEMO_PSYCH_ID, 'lesson', 'How Memory Works', 5),
  parts: [
    part(0, 'What is memory?', 'Encoding, storage, retrieval', 10, true, plainPart('Memory is the process of encoding, storing and retrieving information.')),
    // read_progress is optional lesson-part metadata used for the in-progress bar on the plan
    part(1, 'The multi-store model', 'Atkinson & Shiffrin', 15, false, { ...multiStore, read_progress: 0.6 } as LessonPart['content']),
    part(2, 'Working memory', 'Baddeley & Hitch', 15, false, plainPart('Working memory is an active workspace with several components.')),
    part(3, 'Levels of processing', 'Craik & Lockhart', 12, false, plainPart('Deeper processing leads to stronger memory traces.')),
    part(4, 'Forgetting & interference', '+ checkpoint quiz', 18, false, plainPart('Forgetting happens through decay and interference.')),
  ],
  percent: 35,
};

export const demoLessonSet: StudySet & { materials: Material[] } = {
  ...studySet(DEMO_LESSON_ID, DEMO_PSYCH_ID, 'lesson', 'How Memory Works', 5),
  materials: [
    material('40000000-0000-4000-8000-000000000001', DEMO_PSYCH_ID, 'slides', 'Lecture 7 slides'),
    material('40000000-0000-4000-8000-000000000002', DEMO_PSYCH_ID, 'pdf', 'Ch. 6 PDF'),
    material('40000000-0000-4000-8000-000000000003', DEMO_PSYCH_ID, 'audio', 'lecture audio'),
  ],
};

/* ---------- tutor chat (32) ---------- */

function msg(id: string, role: TutorMessage['role'], content: string, citations: TutorMessage['citations'] = []): TutorMessage {
  return {
    id,
    user_id: UID,
    thread_id: '50000000-0000-4000-8000-000000000001',
    role,
    content,
    citations,
    status: 'complete',
    error: null,
    created_at: T0,
    updated_at: T0,
  };
}

export const demoMessages: TutorMessage[] = [
  msg('m1', 'user', "What's the difference between short-term memory and working memory?"),
  msg(
    'm2',
    'assistant',
    "Good question. They're closely linked but not the same:\n**Short-term memory** is a single, passive store that holds info for ~20 seconds.\n**Working memory** (Baddeley & Hitch) is an active workspace with parts: a phonological loop, a visuospatial sketchpad and a central executive.",
    [{ chunk_id: 1, material_id: '40000000-0000-4000-8000-000000000001', label: 'Lecture 7 slides', page: 12 }],
  ),
  msg('m3', 'user', 'Can you give me an example?'),
  msg(
    'm4',
    'assistant',
    'Doing 14 × 6 in your head: you hold "14" in the phonological loop while the central executive does the maths. Short-term memory just stores; working memory stores *and* processes.',
  ),
];

export const DEMO_TUTOR_REPLY =
  'Great question. **Working memory** is the part of short-term memory that actively manipulates information, while the store itself just holds it for a few seconds.';

/* ---------- podcast (33, 34) ---------- */

export const demoMaterials: Material[] = [
  material('60000000-0000-4000-8000-000000000001', DEMO_BIO_ID, 'pdf', 'Lecture 12.pdf', { page_count: 24 }),
  material('60000000-0000-4000-8000-000000000002', DEMO_BIO_ID, 'slides', 'Week 6 slides', { page_count: 31 }),
  material('60000000-0000-4000-8000-000000000003', DEMO_BIO_ID, 'pdf', 'Chapter 9 notes', { page_count: 12 }),
];

function topic(id: string, name: string, mastery: number): Topic {
  return { id, user_id: UID, course_id: DEMO_BIO_ID, name, mastery, created_at: T0, updated_at: T0 };
}

export const demoTopics: Topic[] = [
  topic('t1', 'Glycolysis', 0.4),
  topic('t2', 'Krebs cycle', 0.3),
  topic('t3', 'Electron transport', 0.8),
  topic('t4', 'ATP synthase', 0.35),
  topic('t5', 'Fermentation', 0.9),
];

export const DEMO_PODCAST_ID = '70000000-0000-4000-8000-000000000001';

export const demoPodcast: Podcast & { audioUrl: string | null } = {
  study_set_id: DEMO_PODCAST_ID,
  user_id: UID,
  host1_voice: 'nova',
  host2_voice: 'onyx',
  length_minutes: 10,
  style: 'exam_review',
  focus_topics: ['Glycolysis', 'Krebs cycle'],
  script: [
    { speaker: 1, start_seconds: 0, text: 'Welcome back to Stoodley Review. Today: cellular respiration, the whole story.' },
    { speaker: 2, start_seconds: 9, text: 'Where do we even start? There are so many steps.' },
    { speaker: 1, start_seconds: 205, text: 'So glycolysis gives us a tiny profit, just two ATP.' },
    { speaker: 2, start_seconds: 222, text: 'Wait, so where does the big payoff actually happen?' },
    { speaker: 1, start_seconds: 240, text: 'The electron transport chain, about 26 to 28 ATP…' },
    { speaker: 2, start_seconds: 300, text: 'And the Krebs cycle in between just loads up the carriers?' },
    { speaker: 1, start_seconds: 330, text: 'Exactly. NADH and FADH₂ carry electrons to the chain.' },
    { speaker: 2, start_seconds: 420, text: 'Got it. What about fermentation when oxygen runs out?' },
    { speaker: 1, start_seconds: 480, text: 'Then cells recycle NAD⁺ by fermenting, and make only two ATP per glucose.' },
    { speaker: 2, start_seconds: 560, text: 'Great recap. That should be an easy exam question.' },
  ],
  audio_path: null,
  duration_seconds: 615,
  playback_position_seconds: 222,
  last_played_at: null,
  created_at: T0,
  updated_at: T0,
  audioUrl: null,
};

export const demoPodcastSet: StudySet & { materials: Material[] } = {
  ...studySet(DEMO_PODCAST_ID, DEMO_BIO_ID, 'podcast', 'Cellular Respiration, Explained', 1),
  materials: demoMaterials.slice(0, 2),
};

/* ---------- lectures (35 to 37) and video (38, 39) ---------- */

export const DEMO_LECTURE_ID = '80000000-0000-4000-8000-000000000001';
export const DEMO_VIDEO_ID = '80000000-0000-4000-8000-000000000002';

/** Lines the simulated live transcript reveals in demo mode (real recordings are transcribed after upload). */
export const demoLiveTranscript: { at: number; text: string }[] = [
  { at: 1862, text: 'So the ladder slides away from the wall at 2 feet per second…' },
  { at: 1880, text: 'We want dy/dt when the base is 6 feet from the wall. First, write the relationship: x² + y² = 100.' },
  { at: 1925, text: 'Now differentiate both sides with respect to t: 2x dx/dt + 2y dy/dt = 0' },
];

export interface LinkedSet {
  id: string;
  kind: StudySet['kind'];
  status: StudySet['status'];
  item_count: number;
  title: string;
}

/** Everything the lecture results and video summary screens need about one material. */
export interface MaterialBundle {
  material: MaterialWithTranscript;
  course: { id: string; name: string; color: string };
  sets: LinkedSet[];
  notes: NotesContent | null;
  bookmarks: MaterialBookmark[];
  cards: { id: string; front: string; back: string }[];
  audioUrl: string | null;
}

export const demoLectureBundle: MaterialBundle = {
  material: {
    ...material(DEMO_LECTURE_ID, DEMO_CALC_ID, 'recording', 'Lecture 14 – Related Rates', { duration_seconds: 3130 }),
    transcript: [
      { start: 0, end: 20, text: "Today we're looking at related rates problems." },
      { start: 252, end: 280, text: 'Step one is to write an equation relating the changing quantities.' },
      { start: 1720, end: 1760, text: 'A 10-foot ladder leans against a wall and slides away at 2 feet per second.' },
      { start: 1904, end: 1940, text: 'This will be on the exam: always substitute known values after differentiating.' },
    ],
  },
  course: { id: DEMO_CALC_ID, name: 'Calculus I', color: 'blue' },
  sets: [
    { id: 'a1', kind: 'notes', status: 'ready', item_count: 3, title: 'Lecture 14 notes' },
    { id: 'a2', kind: 'flashcards', status: 'ready', item_count: 24, title: 'Lecture 14 cards' },
    { id: 'a3', kind: 'quiz', status: 'ready', item_count: 10, title: 'Lecture 14 quiz' },
  ],
  notes: {
    summary: 'Related rates link how fast one quantity changes to how fast another changes.',
    key_points: [],
    sections: [
      {
        title: 'The method',
        start_seconds: 252,
        body: '- Write an equation relating the changing quantities.\n- Differentiate both sides with respect to time t.\n- Substitute known values **after** differentiating.',
      },
      {
        title: 'Sliding ladder example',
        start_seconds: 1720,
        body: 'x² + y² = 100\n2x·dx/dt + 2y·dy/dt = 0\ndy/dt = −(6·2)/8 = −1.5 ft/s',
      },
      { title: 'Expanding circle', start_seconds: 2285, body: '- dA/dt = 2πr · dr/dt' },
    ],
    key_terms: [],
  },
  bookmarks: [{ id: 'b1', user_id: UID, material_id: DEMO_LECTURE_ID, at_seconds: 1904, label: 'Exam hint from Prof. Okafor', created_at: T0 }],
  cards: [
    { id: 'c1', front: 'What is the first step in a related rates problem?', back: 'Write an equation relating the changing quantities.' },
    { id: 'c2', front: 'When do you substitute known values?', back: 'After differentiating, never before.' },
    { id: 'c3', front: 'dA/dt for a circle?', back: '2πr · dr/dt' },
  ],
  audioUrl: null,
};

export const demoVideoBundle: MaterialBundle = {
  material: {
    ...material(DEMO_VIDEO_ID, DEMO_BIO_ID, 'video', 'The Krebs Cycle in 9 Minutes', { duration_seconds: 552, source_url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' }),
    transcript: [],
  },
  course: { id: DEMO_BIO_ID, name: 'Biology 101', color: 'green' },
  sets: [{ id: 'v1', kind: 'notes', status: 'ready', item_count: 5, title: 'Krebs cycle summary' }],
  notes: {
    summary:
      'Acetyl-CoA joins oxaloacetate to form citrate, which is oxidised step by step, releasing 2 CO₂ and loading NADH and FADH₂ for the ETC.',
    key_points: ['Links glycolysis to the electron transport chain', 'Each turn releases 2 CO₂'],
    sections: [
      { title: 'Why the cycle matters', start_seconds: 0, body: 'Links glycolysis to the electron transport chain.' },
      { title: 'Acetyl-CoA enters', start_seconds: 48, body: 'Pyruvate loses CO₂ and becomes a 2-carbon unit.' },
      { title: 'Citrate formation', start_seconds: 135, body: '2C + 4C oxaloacetate → 6C citrate.' },
      { title: 'NADH & FADH₂ loading', start_seconds: 270, body: '3 NADH and 1 FADH₂ per turn.' },
      { title: 'Recap', start_seconds: 500, body: '' },
    ],
    key_terms: [],
  },
  bookmarks: [],
  cards: [],
  audioUrl: null,
};
