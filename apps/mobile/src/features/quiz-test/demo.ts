import type { CourseOverview, Material, QuizAnswer, QuizAttempt, QuizQuestion, QuizResult, StudySet, TestAnswer, TestAttempt, TestQuestion, Topic } from '@stoodley/core';

import { DEMO_NOW, DEMO_USER } from '@/lib/demo';

const NOW_ISO = DEMO_NOW.toISOString();
const uid = DEMO_USER.id;

export const DEMO_COURSE_ID = '00000000-0000-4000-8000-0000000000c1';
export const DEMO_BIO_COURSE_ID = '00000000-0000-4000-8000-0000000000c2';
export const DEMO_QUIZ_ID = '00000000-0000-4000-8000-0000000000a1';
export const DEMO_QUIZ_ATTEMPT_ID = '00000000-0000-4000-8000-0000000000b1';
export const DEMO_TEST_ID = '00000000-0000-4000-8000-0000000000a2';
export const DEMO_TEST_ATTEMPT_ID = '00000000-0000-4000-8000-0000000000b2';

const T_LIMITS = '00000000-0000-4000-8000-0000000000d1';
const T_DERIV = '00000000-0000-4000-8000-0000000000d2';
const T_CHAIN = '00000000-0000-4000-8000-0000000000d3';
const T_RELATED = '00000000-0000-4000-8000-0000000000d4';

const examAt = new Date(DEMO_NOW.getTime() + 9 * 86_400_000).toISOString();

export const demoQuizCourses: CourseOverview[] = [
  {
    id: DEMO_COURSE_ID,
    user_id: uid,
    name: 'Calculus I',
    code: 'MATH 101',
    instructor: null,
    color: 'violet',
    term: null,
    is_archived: false,
    mastery: 0.62,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
    material_count: 5,
    study_set_count: 4,
    next_exam_id: '00000000-0000-4000-8000-0000000000e1',
    next_exam_name: 'Final',
    next_exam_at: examAt,
    next_exam_has_time: false,
  },
  {
    id: DEMO_BIO_COURSE_ID,
    user_id: uid,
    name: 'Biology 101',
    code: 'BIO 101',
    instructor: null,
    color: 'green',
    term: null,
    is_archived: false,
    mastery: 0.58,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
    material_count: 3,
    study_set_count: 3,
    next_exam_id: null,
    next_exam_name: null,
    next_exam_at: null,
    next_exam_has_time: null,
  },
];

function material(n: number, title: string, kind: Material['kind']): Material {
  return {
    id: `00000000-0000-4000-8000-00000000010${n}`,
    user_id: uid,
    course_id: DEMO_COURSE_ID,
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
    processed_at: NOW_ISO,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
    live_token_mints: 0,
    live_token_last_at: null,
  };
}

export const demoQuizMaterials: Material[] = [
  material(1, 'Lecture 9 slides', 'slides'),
  material(2, 'Lecture 10 slides', 'slides'),
  material(3, 'Ch. 3 PDF', 'pdf'),
  material(4, 'Lecture 14 audio', 'audio'),
];

function topic(id: string, name: string, mastery: number): Topic {
  return { id, user_id: uid, course_id: DEMO_COURSE_ID, name, mastery, created_at: NOW_ISO, updated_at: NOW_ISO };
}

export const demoQuizTopics: Topic[] = [
  topic(T_LIMITS, 'Limits & continuity', 0.9),
  topic(T_DERIV, 'Derivative rules', 0.7),
  topic(T_CHAIN, 'Chain rule', 0.45),
  topic(T_RELATED, 'Related rates', 0.95),
];

export const demoQuizSet: StudySet = {
  id: DEMO_QUIZ_ID,
  user_id: uid,
  course_id: DEMO_COURSE_ID,
  kind: 'quiz',
  status: 'ready',
  title: 'Practice quiz',
  difficulty: 'medium',
  settings: {},
  content: null,
  item_count: 15,
  error: null,
  last_studied_at: null,
  created_at: NOW_ISO,
  updated_at: NOW_ISO,
};

function question(position: number, topicId: string, prompt: string, choices: string[], correct: number, explanation: string, source: string): QuizQuestion {
  return {
    id: `00000000-0000-4000-8000-0000000002${String(position).padStart(2, '0')}`,
    user_id: uid,
    study_set_id: DEMO_QUIZ_ID,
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

export const demoQuizQuestions: QuizQuestion[] = [
  question(1, T_LIMITS, 'lim (x→2) (x² − 4) / (x − 2) = ?', ['4', '2', '0', 'Undefined'], 0, 'Factor the numerator as (x − 2)(x + 2), cancel (x − 2), and substitute x = 2 to get 4.', 'Lecture 9 slides, p. 3'),
  question(2, T_LIMITS, 'A function f is continuous at x = a when…', ['f(a) is defined only', 'the limit exists only', 'lim f(x) as x→a equals f(a)', 'f′(a) exists'], 2, 'Continuity needs three things: f(a) is defined, the limit exists, and the two are equal.', 'Lecture 9 slides, p. 6'),
  question(3, T_LIMITS, 'lim (x→∞) 1/x = ?', ['∞', '1', '0', 'Undefined'], 2, 'As x grows without bound, 1/x shrinks toward 0.', 'Ch. 3 PDF, p. 12'),
  question(4, T_LIMITS, 'lim (x→0) sin(x) / x = ?', ['0', '1', '∞', 'Undefined'], 1, 'A standard limit: as x → 0, sin(x) and x shrink at the same rate, so the ratio approaches 1.', 'Lecture 9 slides, p. 9'),
  question(5, T_DERIV, 'd/dx [x⁵] = ?', ['x⁴', '5x⁴', '5x⁵', '4x⁵'], 1, 'Power rule: bring the exponent down and subtract one.', 'Lecture 10 slides, p. 2'),
  question(6, T_DERIV, 'd/dx [x · ln x] = ?', ['ln x', '1/x', 'ln x + 1', 'x + ln x'], 2, 'Product rule: 1 · ln x + x · (1/x) = ln x + 1.', 'Lecture 10 slides, p. 5'),
  question(7, T_CHAIN, 'What is the derivative of f(x) = sin(3x²)?', ['cos(3x²)', '6x · cos(3x²)', '3x² · cos(3x²)', '−6x · sin(3x²)'], 1, 'Use the chain rule: the outer derivative cos(u) is multiplied by the inner derivative u′ = 6x, so f′(x) = 6x · cos(3x²).', 'Lecture 10 slides, p. 8'),
  question(8, T_DERIV, 'd/dx [x / (x + 1)] = ?', ['1 / (x + 1)²', '1 / (x + 1)', 'x / (x + 1)²', '(2x + 1) / (x + 1)²'], 0, 'Quotient rule: ((x + 1) − x) / (x + 1)² = 1 / (x + 1)².', 'Lecture 10 slides, p. 6'),
  question(9, T_DERIV, 'd/dx [cos x] = ?', ['sin x', '−sin x', '−cos x', 'tan x'], 1, 'The derivative of cosine is negative sine.', 'Lecture 10 slides, p. 4'),
  question(10, T_CHAIN, 'd/dx [(2x + 1)⁴] = ?', ['4(2x + 1)³', '8(2x + 1)³', '2(2x + 1)⁴', '(2x + 1)³'], 1, 'Outer: 4u³. Inner: u′ = 2. Multiply to get 8(2x + 1)³.', 'Lecture 10 slides, p. 8'),
  question(11, T_CHAIN, 'd/dx [e^(2x) · x]', ['2e^(2x)', 'e^(2x)(2x + 1)', 'e^(2x)', '2x · e^(2x)'], 1, 'Product rule with the chain rule on e^(2x): 2e^(2x) · x + e^(2x) · 1 = e^(2x)(2x + 1).', 'Lecture 10 slides, p. 9'),
  question(12, T_CHAIN, 'd/dx [ln(x² + 1)] = ?', ['1 / (x² + 1)', '2x / (x² + 1)', '2x', 'ln(2x)'], 1, 'Outer: 1/u. Inner: u′ = 2x. Multiply to get 2x / (x² + 1).', 'Ch. 3 PDF, p. 21'),
  question(13, T_DERIV, 'd/dx [tan x] = ?', ['sec² x', 'cot x', '−csc² x', 'sec x'], 0, 'The derivative of tangent is secant squared.', 'Lecture 10 slides, p. 4'),
  question(14, T_CHAIN, 'd/dx [√(4x − 1)] = ?', ['1 / √(4x − 1)', '2 / √(4x − 1)', '4 / √(4x − 1)', '√(4x − 1) / 2'], 1, 'Outer: 1 / (2√u). Inner: u′ = 4. Multiply to get 2 / √(4x − 1).', 'Ch. 3 PDF, p. 23'),
  question(15, T_RELATED, 'A circle’s radius grows at 2 cm/s. At r = 5 cm, how fast is the area growing?', ['10π cm²/s', '20π cm²/s', '25π cm²/s', '50π cm²/s'], 1, 'A = πr², so dA/dt = 2πr · dr/dt = 2π · 5 · 2 = 20π.', 'Lecture 14 audio, 12:40'),
];

export const demoQuizAttempt: QuizAttempt = {
  id: DEMO_QUIZ_ATTEMPT_ID,
  user_id: uid,
  study_set_id: DEMO_QUIZ_ID,
  timed: false,
  time_limit_seconds: null,
  question_count: 15,
  correct_count: 12,
  score_percent: 80,
  duration_seconds: 582,
  started_at: NOW_ISO,
  finished_at: NOW_ISO,
};

export const demoPreviousQuizAttempt: QuizAttempt = {
  ...demoQuizAttempt,
  id: '00000000-0000-4000-8000-0000000000b0',
  correct_count: 11,
  score_percent: 74,
  started_at: new Date(DEMO_NOW.getTime() - 3 * 86_400_000).toISOString(),
  finished_at: new Date(DEMO_NOW.getTime() - 3 * 86_400_000).toISOString(),
};

export const demoQuizAttempts: QuizAttempt[] = [demoQuizAttempt, demoPreviousQuizAttempt];

function wrongAnswer(q: QuizQuestion, selected: number): { question: QuizQuestion; answer: QuizAnswer } {
  return {
    question: q,
    answer: {
      id: `00000000-0000-4000-8000-0000000003${String(q.position).padStart(2, '0')}`,
      user_id: uid,
      attempt_id: DEMO_QUIZ_ATTEMPT_ID,
      question_id: q.id,
      selected_index: selected,
      is_correct: false,
      time_ms: 31_000,
      answered_at: NOW_ISO,
    },
  };
}

export const demoQuizResult: QuizResult = {
  attempt: demoQuizAttempt,
  by_topic: [
    { topic_id: T_LIMITS, name: 'Limits', correct: 4, total: 4 },
    { topic_id: T_DERIV, name: 'Derivatives', correct: 5, total: 6 },
    { topic_id: T_CHAIN, name: 'Chain rule', correct: 3, total: 5 },
  ],
  wrong: [wrongAnswer(demoQuizQuestions[3]!, 0), wrongAnswer(demoQuizQuestions[10]!, 0), wrongAnswer(demoQuizQuestions[12]!, 2)],
};

/* ---------------------------- written test ---------------------------- */

export const demoTestSet: StudySet = {
  ...demoQuizSet,
  id: DEMO_TEST_ID,
  course_id: DEMO_BIO_COURSE_ID,
  kind: 'written_test',
  title: 'Written test',
  item_count: 5,
};

function testQuestion(position: number, prompt: string, points: number, hint: string, model: string): TestQuestion {
  return {
    id: `00000000-0000-4000-8000-0000000004${String(position).padStart(2, '0')}`,
    user_id: uid,
    study_set_id: DEMO_TEST_ID,
    topic_id: null,
    position,
    prompt,
    points,
    hint,
    model_answer: model,
    rubric: null,
    created_at: NOW_ISO,
  };
}

export const demoTestQuestions: TestQuestion[] = [
  testQuestion(1, 'Describe the role of NADH in cellular respiration.', 10, 'Think about where its electrons end up.', 'NADH carries high-energy electrons from glycolysis and the Krebs cycle to the electron transport chain, where they drive proton pumping and ATP synthesis.'),
  testQuestion(2, 'Explain why the electron transport chain stops if oxygen is not available.', 10, 'Which molecule sits at the very end of the chain?', 'O₂ accepts electrons at Complex IV and forms H₂O. Without O₂, electrons can’t be passed on, the carriers stay reduced and proton pumping stops. The H⁺ gradient dissipates, ATP synthase halts, and NADH can’t be oxidised back to NAD⁺, so earlier stages slow down as well.'),
  testQuestion(3, 'Compare substrate-level phosphorylation with oxidative phosphorylation.', 10, 'Where does each one happen?', 'Substrate-level phosphorylation transfers a phosphate directly to ADP in glycolysis and the Krebs cycle. Oxidative phosphorylation uses the proton gradient and ATP synthase and makes most of the ATP.'),
  testQuestion(4, 'What happens to pyruvate when oxygen is absent in human muscle?', 10, 'Think about regenerating NAD⁺.', 'Pyruvate is reduced to lactate, which regenerates NAD⁺ so glycolysis can continue making a small amount of ATP.'),
  testQuestion(5, 'Why does the Krebs cycle produce more reduced carriers than ATP?', 10, 'Count the products per turn.', 'Each turn yields 3 NADH, 1 FADH₂ and 1 ATP. The carriers deliver their electrons to the chain, where far more ATP is made.'),
];

export const demoTestAttempt: TestAttempt = {
  id: DEMO_TEST_ATTEMPT_ID,
  user_id: uid,
  study_set_id: DEMO_TEST_ID,
  time_limit_seconds: 1500,
  score_points: null,
  max_points: null,
  score_percent: null,
  started_at: NOW_ISO,
  finished_at: null,
};

export const demoTestSampleAnswer =
  'Oxygen is the final electron acceptor at the end of the chain. Without it, electrons can’t leave the last complex so the chain backs up. Then NADH can’t drop off its electrons and the proton gradient isn’t maintained, so ATP synthase stops making ATP.';

/** Graded answer returned by the demo grader (matches the design: 8/10). */
export function demoGradedAnswer(question: TestQuestion, attemptId: string, text: string): TestAnswer {
  return {
    id: `00000000-0000-4000-8000-0000000005${String(question.position).padStart(2, '0')}`,
    user_id: uid,
    attempt_id: attemptId,
    question_id: question.id,
    answer_text: text,
    status: 'graded',
    submitted_at: NOW_ISO,
    score: Math.round(question.points * 0.8),
    feedback: {
      summary: 'Strong answer!',
      detail: 'You explained the mechanism well. Add the role of water and NAD⁺ for full marks.',
      got_right: ['Oxygen is the final electron acceptor.', 'Electrons back up and the chain stalls.', 'Proton gradient collapses, so ATP synthase stops.'],
      missed: ['Oxygen combines with electrons and H⁺ to form water.', 'NAD⁺ isn’t regenerated, so glycolysis and Krebs slow too.'],
      model_answer: question.model_answer,
    },
    graded_at: NOW_ISO,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  };
}
