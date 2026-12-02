import { countCards, type DeckCounts, type Flashcard, type NotesContent, type StudySet, type StudySetOverview } from '@stoodley/core';

import { DEMO_NOW, DEMO_USER } from '@/lib/demo';

const BIO = { course_id: 'course-bio101', course_name: 'Biology 101', course_code: 'BIO 101', course_color: 'violet' } as const;
const NOW_ISO = DEMO_NOW.toISOString();
const HOURS_AGO_2 = new Date(DEMO_NOW.getTime() - 2 * 3600_000).toISOString();

type Base = Omit<StudySetOverview, 'id' | 'kind' | 'title' | 'item_count' | 'progress_count' | 'best_score_percent' | 'key_term_count' | 'duration_seconds'>;
const base: Base = {
  user_id: DEMO_USER.id,
  ...BIO,
  status: 'ready',
  difficulty: 'medium',
  last_studied_at: HOURS_AGO_2,
  created_at: NOW_ISO,
};

export const DECK_ID = 'set-krebs';
export const NOTES_ID = 'set-respiration-notes';

/** Library rows from the spec (Biology 101, Calculus I, Intro to Psychology). */
export const demoLibrary: StudySetOverview[] = [
  { ...base, id: DECK_ID, kind: 'flashcards', title: 'Krebs Cycle', item_count: 40, progress_count: 18, best_score_percent: null, key_term_count: null, duration_seconds: null },
  { ...base, id: NOTES_ID, kind: 'notes', title: 'Cellular Respiration', item_count: 4, progress_count: null, best_score_percent: null, key_term_count: 12, duration_seconds: null },
  {
    ...base,
    id: 'set-derivatives',
    kind: 'quiz',
    title: 'Derivative Rules',
    course_id: 'course-calc1',
    course_name: 'Calculus I',
    course_code: 'MATH 101',
    course_color: 'blue',
    item_count: 15,
    progress_count: null,
    best_score_percent: 80,
    key_term_count: null,
    duration_seconds: null,
  },
  { ...base, id: 'set-podcast', kind: 'podcast', title: 'Cellular Respiration, Explained', item_count: 1, progress_count: null, best_score_percent: null, key_term_count: null, duration_seconds: 600 },
  { ...base, id: 'set-etc-test', kind: 'written_test', title: 'Electron Transport Chain', item_count: 5, progress_count: null, best_score_percent: 74, key_term_count: null, duration_seconds: null },
  {
    ...base,
    id: 'set-memory',
    kind: 'lesson',
    title: 'How Memory Works',
    course_id: 'course-psych',
    course_name: 'Intro to Psychology',
    course_code: 'PSY 101',
    course_color: 'amber',
    item_count: 5,
    progress_count: 2,
    best_score_percent: null,
    key_term_count: null,
    duration_seconds: null,
  },
];

const KREBS_CARDS: { front: string; back: string; explanation: string | null; memory_tip: string | null }[] = [
  { front: 'Where does the Krebs cycle take place?', back: 'In the mitochondrial matrix.', explanation: 'Enzymes of the cycle sit in the matrix, apart from succinate dehydrogenase on the inner membrane.', memory_tip: null },
  { front: 'What molecule enters the cycle from pyruvate?', back: 'Acetyl-CoA (2 carbons).', explanation: 'Pyruvate is converted to acetyl-CoA before it joins oxaloacetate to make citrate.', memory_tip: null },
  { front: 'Products of one turn?', back: '3 NADH, 1 FADH₂, 1 ATP (GTP), 2 CO₂.', explanation: 'Each glucose runs the cycle twice, so double these numbers per glucose.', memory_tip: null },
  {
    front: 'What is the net ATP yield of glycolysis per glucose molecule?',
    back: '2 ATP',
    explanation: '4 ATP are produced but 2 are invested in the first steps. Glycolysis also produces 2 NADH.',
    memory_tip: 'Spend 2, earn 4.',
  },
];

function card(i: number): Flashcard {
  const src = KREBS_CARDS[i];
  // 18 known (state 2), 12 learning (state 1), 10 new (state 0).
  const state = i < 18 ? 2 : i < 30 ? 1 : 0;
  return {
    id: `card-${i + 1}`,
    user_id: DEMO_USER.id,
    study_set_id: DECK_ID,
    topic_id: null,
    position: i,
    front: src?.front ?? `Krebs cycle question ${i + 1}`,
    back: src?.back ?? `Answer ${i + 1}`,
    explanation: src?.explanation ?? null,
    memory_tip: src?.memory_tip ?? null,
    due: state === 0 ? NOW_ISO : new Date(DEMO_NOW.getTime() - 3600_000).toISOString(),
    stability: state === 0 ? 0 : 3,
    difficulty: state === 0 ? 0 : 5,
    elapsed_days: 0,
    scheduled_days: 0,
    learning_steps: 0,
    reps: state === 0 ? 0 : 2,
    lapses: 0,
    state,
    last_review: state === 0 ? null : HOURS_AGO_2,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  };
}

const demoDeckSet: StudySet = {
  id: DECK_ID,
  user_id: DEMO_USER.id,
  course_id: BIO.course_id,
  kind: 'flashcards',
  status: 'ready',
  title: 'Krebs Cycle',
  difficulty: 'medium',
  settings: {},
  content: null,
  item_count: 40,
  error: null,
  last_studied_at: HOURS_AGO_2,
  created_at: NOW_ISO,
  updated_at: NOW_ISO,
};

export interface DeckData {
  set: StudySet;
  cards: Flashcard[];
  counts: DeckCounts;
  courseName: string;
}

const demoCards = Array.from({ length: 40 }, (_, i) => card(i));
export const demoDeck: DeckData = { set: demoDeckSet, cards: demoCards, counts: countCards(demoCards, DEMO_NOW), courseName: BIO.course_name };

export const demoQueueAll: Flashcard[] = demoCards;
/** Unknown-only queue: learning and new cards. */
export const demoQueueUnknown: Flashcard[] = demoCards.filter((c) => c.state !== 2);

export interface NotesData {
  set: StudySet;
  content: NotesContent;
  courseName: string;
  sourceTitle: string | null;
}

export const demoNotes: NotesData = {
  set: { ...demoDeckSet, id: NOTES_ID, kind: 'notes', title: 'Cellular Respiration', item_count: 4 },
  courseName: BIO.course_name,
  sourceTitle: 'Lecture 12 PDF',
  content: {
    summary:
      'Cells break down glucose to make ATP in three stages: glycolysis in the cytoplasm, the Krebs cycle in the mitochondrial matrix, and the electron transport chain on the inner membrane. Oxygen is the final electron acceptor.',
    key_points: [
      'Glycolysis nets 2 ATP and 2 NADH per glucose, no oxygen needed.',
      'Each turn of the Krebs cycle yields 3 NADH, 1 FADH₂ and 1 ATP.',
      'The ETC produces about 26–28 ATP by oxidative phosphorylation.',
    ],
    sections: [
      { title: 'Glycolysis', body: 'Glucose is split into two pyruvate in the cytoplasm, netting 2 ATP and 2 NADH.', page: 2 },
      { title: 'Pyruvate oxidation', body: 'Pyruvate enters the mitochondrion and is converted to acetyl-CoA, releasing CO₂ and NADH.', page: 5 },
      { title: 'Krebs cycle', body: 'Acetyl-CoA is oxidised in the matrix, producing NADH, FADH₂, ATP and CO₂.', page: 7 },
      { title: 'Electron transport chain', body: 'NADH and FADH₂ pass electrons along the inner membrane; the proton gradient drives ATP synthase.', page: 10, exam_hint: 'Know where oxygen acts.' },
    ],
    key_terms: [
      { term: 'ATP', definition: "The cell's energy currency, released by breaking phosphate bonds." },
      { term: 'NADH', definition: 'Electron carrier that feeds the electron transport chain.' },
      { term: 'Pyruvate', definition: '3-carbon product of glycolysis.' },
      { term: 'Acetyl-CoA', definition: '2-carbon molecule that enters the Krebs cycle.' },
      { term: 'FADH₂', definition: 'Electron carrier that donates to the electron transport chain.' },
      { term: 'Matrix', definition: 'Inner compartment of the mitochondrion where the Krebs cycle runs.' },
    ],
  },
};
