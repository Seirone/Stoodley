import { countCards, type DeckCounts, type Flashcard, type QuizQuestion, type StudySet, type Topic } from '@stoodley/core';

import { DEMO_NOW, DEMO_USER } from '@/lib/demo';

const NOW_ISO = DEMO_NOW.toISOString();
const uid = DEMO_USER.id;

/* ------------------------------ flashcards ------------------------------ */

const DECK_ID = 'set-krebs';
const COURSE_ID = 'course-bio101';

const CARDS: { front: string; back: string; explanation: string | null; memory_tip: string | null }[] = [
  {
    front: 'What is the net ATP yield of glycolysis per glucose molecule?',
    back: '2 ATP',
    explanation: '4 ATP are produced but 2 are invested in the first steps. Glycolysis also produces 2 NADH.',
    memory_tip: 'Spend 2, earn 4.',
  },
  { front: 'Where does the Krebs cycle take place?', back: 'In the mitochondrial matrix.', explanation: 'Enzymes of the cycle sit in the matrix, apart from succinate dehydrogenase on the inner membrane.', memory_tip: null },
  { front: 'What molecule enters the cycle from pyruvate?', back: 'Acetyl-CoA (2 carbons).', explanation: 'Pyruvate is converted to acetyl-CoA before it joins oxaloacetate to make citrate.', memory_tip: null },
  { front: 'Products of one turn?', back: '3 NADH, 1 FADH₂, 1 ATP (GTP), 2 CO₂.', explanation: 'Each glucose runs the cycle twice, so double these numbers per glucose.', memory_tip: null },
];

function card(i: number): Flashcard {
  const src = CARDS[i];
  // 18 known (state 2), 12 learning (state 1), 10 new (state 0).
  const state = i < 18 ? 2 : i < 30 ? 1 : 0;
  return {
    id: `card-${i + 1}`,
    user_id: uid,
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
    last_review: state === 0 ? null : NOW_ISO,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  };
}

const demoSet: StudySet = {
  id: DECK_ID,
  user_id: uid,
  course_id: COURSE_ID,
  kind: 'flashcards',
  status: 'ready',
  title: 'Krebs Cycle',
  difficulty: 'medium',
  settings: {},
  content: null,
  item_count: 40,
  error: null,
  last_studied_at: NOW_ISO,
  created_at: NOW_ISO,
  updated_at: NOW_ISO,
};

export interface StudyDeck {
  set: StudySet;
  courseName: string;
  counts: DeckCounts;
  /** The study queue, in order. */
  queue: Flashcard[];
}

const demoCards = Array.from({ length: 40 }, (_, i) => card(i));
export const demoStudyDeck: StudyDeck = { set: demoSet, courseName: 'Biology 101', counts: countCards(demoCards, DEMO_NOW), queue: demoCards };

/* --------------------------------- quiz --------------------------------- */

const QUIZ_ID = '00000000-0000-4000-8000-0000000000a1';
const T_LIMITS = '00000000-0000-4000-8000-0000000000d1';
const T_DERIV = '00000000-0000-4000-8000-0000000000d2';
const T_CHAIN = '00000000-0000-4000-8000-0000000000d3';
const T_RELATED = '00000000-0000-4000-8000-0000000000d4';

function topic(id: string, name: string): Topic {
  return { id, user_id: uid, course_id: 'course-calc1', name, mastery: 0.5, created_at: NOW_ISO, updated_at: NOW_ISO };
}

function question(position: number, topicId: string, prompt: string, choices: string[], correct: number, explanation: string, source: string): QuizQuestion {
  return {
    id: `00000000-0000-4000-8000-0000000002${String(position).padStart(2, '0')}`,
    user_id: uid,
    study_set_id: QUIZ_ID,
    topic_id: topicId,
    position,
    prompt,
    choices,
    correct_index: correct,
    explanation,
    source_material_id: null,
    source_page: null,
    source_label: source,
    created_at: NOW_ISO,
  };
}

export interface QuizData {
  set: StudySet;
  courseName: string;
  topics: Topic[];
  questions: QuizQuestion[];
  /** Best finished attempt so far (percent), if any. */
  bestPercent: number | null;
}

export const demoQuiz: QuizData = {
  set: { ...demoSet, id: QUIZ_ID, course_id: 'course-calc1', kind: 'quiz', title: 'Derivatives & chain rule', item_count: 15, last_studied_at: null },
  courseName: 'Calculus I',
  bestPercent: 80,
  topics: [topic(T_LIMITS, 'Limits & continuity'), topic(T_DERIV, 'Derivative rules'), topic(T_CHAIN, 'Chain rule'), topic(T_RELATED, 'Related rates')],
  questions: [
    question(1, T_CHAIN, 'What is the derivative of f(x) = sin(3x²)?', ['cos(3x²)', '6x · cos(3x²)', '3x² · cos(3x²)', '−6x · sin(3x²)'], 1, 'Use the chain rule: the derivative of the outer function, cos(u), is multiplied by the derivative of the inner function u = 3x², which is 6x. So f′(x) = 6x · cos(3x²).', 'Lecture 10 slides, p. 8'),
    question(2, T_LIMITS, 'lim (x→2) (x² − 4) / (x − 2) = ?', ['4', '2', '0', 'Undefined'], 0, 'Factor the numerator as (x − 2)(x + 2), cancel (x − 2), and substitute x = 2 to get 4.', 'Lecture 9 slides, p. 3'),
    question(3, T_LIMITS, 'A function f is continuous at x = a when…', ['f(a) is defined only', 'the limit exists only', 'lim f(x) as x→a equals f(a)', 'f′(a) exists'], 2, 'Continuity needs three things: f(a) is defined, the limit exists, and the two are equal.', 'Lecture 9 slides, p. 6'),
    question(4, T_LIMITS, 'lim (x→0) sin(x) / x = ?', ['0', '1', '∞', 'Undefined'], 1, 'A standard limit: as x → 0, sin(x) and x shrink at the same rate, so the ratio approaches 1.', 'Lecture 9 slides, p. 9'),
    question(5, T_DERIV, 'd/dx [x⁵] = ?', ['x⁴', '5x⁴', '5x⁵', '4x⁵'], 1, 'Power rule: bring the exponent down and subtract one.', 'Lecture 10 slides, p. 2'),
    question(6, T_DERIV, 'd/dx [x · ln x] = ?', ['ln x', '1/x', 'ln x + 1', 'x + ln x'], 2, 'Product rule: 1 · ln x + x · (1/x) = ln x + 1.', 'Lecture 10 slides, p. 5'),
    question(7, T_DERIV, 'd/dx [x / (x + 1)] = ?', ['1 / (x + 1)²', '1 / (x + 1)', 'x / (x + 1)²', '(2x + 1) / (x + 1)²'], 0, 'Quotient rule: ((x + 1) − x) / (x + 1)² = 1 / (x + 1)².', 'Lecture 10 slides, p. 6'),
    question(8, T_DERIV, 'd/dx [cos x] = ?', ['sin x', '−sin x', '−cos x', 'tan x'], 1, 'The derivative of cosine is negative sine.', 'Lecture 10 slides, p. 4'),
    question(9, T_CHAIN, 'd/dx [(2x + 1)⁴] = ?', ['4(2x + 1)³', '8(2x + 1)³', '2(2x + 1)⁴', '(2x + 1)³'], 1, 'Outer: 4u³. Inner: u′ = 2. Multiply to get 8(2x + 1)³.', 'Lecture 10 slides, p. 8'),
    question(10, T_CHAIN, 'd/dx [ln(x² + 1)] = ?', ['1 / (x² + 1)', '2x / (x² + 1)', '2x', 'ln(2x)'], 1, 'Outer: 1/u. Inner: u′ = 2x. Multiply to get 2x / (x² + 1).', 'Ch. 3 PDF, p. 21'),
    question(11, T_DERIV, 'd/dx [tan x] = ?', ['sec² x', 'cot x', '−csc² x', 'sec x'], 0, 'The derivative of tangent is secant squared.', 'Lecture 10 slides, p. 4'),
    question(12, T_CHAIN, 'd/dx [√(4x − 1)] = ?', ['1 / √(4x − 1)', '2 / √(4x − 1)', '4 / √(4x − 1)', '√(4x − 1) / 2'], 1, 'Outer: 1 / (2√u). Inner: u′ = 4. Multiply to get 2 / √(4x − 1).', 'Ch. 3 PDF, p. 23'),
    question(13, T_RELATED, 'A circle’s radius grows at 2 cm/s. At r = 5 cm, how fast is the area growing?', ['10π cm²/s', '20π cm²/s', '25π cm²/s', '50π cm²/s'], 1, 'A = πr², so dA/dt = 2πr · dr/dt = 2π · 5 · 2 = 20π.', 'Lecture 14 audio, 12:40'),
    question(14, T_CHAIN, 'd/dx [e^(2x) · x]', ['2e^(2x)', 'e^(2x)(2x + 1)', 'e^(2x)', '2x · e^(2x)'], 1, 'Product rule with the chain rule on e^(2x): 2e^(2x) · x + e^(2x) · 1 = e^(2x)(2x + 1).', 'Lecture 10 slides, p. 9'),
    question(15, T_LIMITS, 'lim (x→∞) 1/x = ?', ['∞', '1', '0', 'Undefined'], 2, 'As x grows without bound, 1/x shrinks toward 0.', 'Ch. 3 PDF, p. 12'),
  ],
};
