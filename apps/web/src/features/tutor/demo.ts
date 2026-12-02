import type { LessonPart, StudySet, TutorMessage } from '@stoodley/core';

import { DEMO_USER } from '@/lib/demo';

import type { TutorContext, TutorThreadData } from './types';

const T0 = '2026-12-01T09:00:00.000Z';
const UID = DEMO_USER.id;
const COURSE_ID = '10000000-0000-4000-8000-000000000003';
const LESSON_ID = '30000000-0000-4000-8000-000000000001';
const MATERIAL_ID = '40000000-0000-4000-8000-000000000001';

function part(position: number, title: string, content: LessonPart['content'], done: boolean): LessonPart {
  return {
    id: `20000000-0000-4000-8000-00000000000${position}`,
    user_id: UID,
    study_set_id: LESSON_ID,
    position,
    title,
    subtitle: null,
    est_minutes: position === 1 ? 15 : 10,
    content,
    completed_at: done ? T0 : null,
    created_at: T0,
  } as LessonPart;
}

const plain = (text: string): LessonPart['content'] => ({ blocks: [{ type: 'paragraph', text }] });

const multiStore: LessonPart['content'] = {
  blocks: [
    {
      type: 'paragraph',
      text: "Atkinson and Shiffrin (1968) proposed that memory moves through three separate stores. Information only passes to the next store if you **pay attention** to it, and only stays in long-term memory if it's **rehearsed**.",
    },
    {
      type: 'diagram',
      boxes: [
        { title: 'Sensory memory', sub: 'under 1 second' },
        { title: 'Short-term memory', sub: '~20 s · 7 ± 2 items' },
        { title: 'Long-term memory', sub: 'unlimited' },
      ],
    },
  ],
  exam_tip: "**Exam tip from your lecture:** Dr. Chen said to know one strength (clear structure, supported by case studies) and one criticism (too simple; STM isn't a single store).",
  quick_check: { question: 'What moves information from STM into LTM?', options: ['Rehearsal', 'Sensory input', 'Forgetting'], answer_index: 0 },
};

const set: StudySet = {
  id: LESSON_ID,
  user_id: UID,
  course_id: COURSE_ID,
  kind: 'lesson',
  status: 'ready',
  title: 'How Memory Works',
  difficulty: null,
  settings: {},
  content: null,
  item_count: 5,
  error: null,
  last_studied_at: null,
  created_at: T0,
  updated_at: T0,
} as StudySet;

export const demoTutorContext: TutorContext = {
  course: { id: COURSE_ID, name: 'Intro to Psychology', color: 'pink' },
  materialCount: 3,
  lesson: {
    set,
    parts: [
      part(0, 'What is memory?', plain('Memory is the process of encoding, storing and retrieving information.'), true),
      part(1, 'The multi-store model', multiStore, false),
      part(2, 'Working memory', plain('Working memory is an active workspace with several components.'), false),
      part(3, 'Levels of processing', plain('Deeper processing leads to stronger memory traces.'), false),
      part(4, 'Forgetting', plain('Forgetting happens through decay and interference.'), false),
    ],
    percent: 35,
  },
};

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
  } as TutorMessage;
}

export const demoTutorThread: TutorThreadData = {
  threadId: '50000000-0000-4000-8000-000000000001',
  messages: [
    msg('m1', 'user', "What's the difference between short-term memory and working memory?"),
    msg(
      'm2',
      'assistant',
      "Good question. They're closely linked but not the same:\n**Short-term memory** is a single, passive store that holds info for about 20 seconds.\n**Working memory** (Baddeley & Hitch) is an active workspace with parts: a phonological loop, a visuospatial sketchpad and a central executive.",
      [{ chunk_id: 1, material_id: MATERIAL_ID, label: 'Lecture 7 slides', page: 12 }],
    ),
    msg('m3', 'user', 'Can you give me an example?'),
    msg(
      'm4',
      'assistant',
      'Working out 14 × 6 in your head: you hold "14" in the phonological loop while the central executive does the maths. Short-term memory just stores; working memory stores *and* processes.',
    ),
  ],
};

export const DEMO_TUTOR_REPLY =
  'Great question. **Working memory** is the part of short-term memory that actively manipulates information, while the store itself just holds it for a few seconds.';
