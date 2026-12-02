import {
  answerQuizQuestion,
  finishQuizAttempt,
  generateStudySets,
  getTestResult,
  saveTestDraft,
  startQuizAttempt,
  startTestAttempt,
  submitTestAnswer,
  watchTestAttempt,
  type Difficulty,
  type QuizAttempt,
  type QuizQuestion,
  type QuizResult,
  type StoodleyClient,
  type TestAnswer,
  type TestAttempt,
  type TestQuestion,
} from '@stoodley/core';

import { demoResolve, isDemo } from '@/lib/demo';

import { demoGradedAnswer, demoQuizAttempt, demoQuizResult, demoTestAttempt, DEMO_QUIZ_ID } from './demo';

/** Seconds per question when timed mode is on (the "1 minute per question" rule from the design). */
export const SECONDS_PER_QUESTION = 60;

export type QuestionCount = 10 | 15 | 20 | 30;

export interface QuizSetupInput {
  courseId: string;
  materialIds: string[];
  topicNames: string[];
  count: QuestionCount;
  difficulty: Difficulty;
  timed: boolean;
}

/** Ask the backend to generate a quiz study set; returns the new set id (the question screen waits for it). */
export async function generateQuiz(client: StoodleyClient, input: QuizSetupInput): Promise<{ studySetId: string }> {
  if (isDemo) return demoResolve({ studySetId: DEMO_QUIZ_ID }, 500);
  const res = await generateStudySets(client, {
    course_id: input.courseId,
    material_ids: input.materialIds,
    outputs: [
      {
        kind: 'quiz',
        difficulty: input.difficulty,
        settings: {
          question_count: input.count,
          topics: input.topicNames.length ? input.topicNames : undefined,
          timed: input.timed,
          seconds_per_question: input.timed ? SECONDS_PER_QUESTION : undefined,
        },
      },
    ],
  });
  const item = res.items.find((i) => i.kind === 'quiz');
  if (!item) throw new Error('The quiz could not be created.');
  return { studySetId: item.study_set_id };
}

export async function beginQuizAttempt(client: StoodleyClient, setId: string, timed: boolean, questionCount: number): Promise<QuizAttempt> {
  if (isDemo) return demoResolve(demoQuizAttempt, 150);
  return startQuizAttempt(client, setId, timed ? { timed: true, time_limit_seconds: questionCount * SECONDS_PER_QUESTION } : { timed: false });
}

/** Record an answer; resolves to whether it was correct. `selected` null = timed out. */
export async function recordQuizAnswer(
  client: StoodleyClient,
  args: { attemptId: string; question: QuizQuestion; selected: number | null; timeMs: number },
): Promise<boolean> {
  if (isDemo) return demoResolve(args.selected === args.question.correct_index, 120);
  const row = await answerQuizQuestion(client, {
    attempt_id: args.attemptId,
    question_id: args.question.id,
    selected_index: args.selected,
    time_ms: args.timeMs,
  });
  return row.is_correct;
}

export async function completeQuiz(client: StoodleyClient, attemptId: string): Promise<QuizResult> {
  if (isDemo) return demoResolve(demoQuizResult, 200);
  return finishQuizAttempt(client, attemptId);
}

/* ---------------------------- written test ---------------------------- */

export async function beginTestAttempt(client: StoodleyClient, setId: string, timeLimitSeconds?: number): Promise<TestAttempt> {
  if (isDemo) return demoResolve(demoTestAttempt, 150);
  return startTestAttempt(client, setId, timeLimitSeconds);
}

/** Autosave. Resolves to the answer row id (null in demo mode, where nothing is stored). */
export async function saveDraft(client: StoodleyClient, args: { attemptId: string; questionId: string; text: string }): Promise<string | null> {
  if (isDemo) return null;
  const row = await saveTestDraft(client, { attempt_id: args.attemptId, question_id: args.questionId, text: args.text });
  return row.id;
}

const GRADE_POLL_MS = 2500;
const GRADE_TIMEOUT_MS = 90_000;

/** Save the final text, lock the answer, then wait for the AI grader (realtime with a polling fallback). */
export async function submitForGrading(
  client: StoodleyClient,
  args: { attemptId: string; question: TestQuestion; text: string },
): Promise<TestAnswer> {
  if (isDemo) return demoResolve(demoGradedAnswer(args.question, args.attemptId, args.text), 1400);

  const draft = await saveTestDraft(client, { attempt_id: args.attemptId, question_id: args.question.id, text: args.text });
  await submitTestAnswer(client, draft.id);

  return new Promise<TestAnswer>((resolve, reject) => {
    let done = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopWatching: (() => void) | undefined;

    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      if (timer) clearInterval(timer);
      stopWatching?.();
      clearTimeout(deadline);
      fn();
    };
    const consider = (a: TestAnswer | null | undefined) => {
      if (!a || a.id !== draft.id) return;
      if (a.status === 'graded') finish(() => resolve(a));
      else if (a.status === 'failed') finish(() => reject(new Error('Grading failed. Please try submitting again.')));
    };
    const deadline = setTimeout(() => finish(() => reject(new Error('Grading is taking longer than expected. Please try again.'))), GRADE_TIMEOUT_MS);

    stopWatching = watchTestAttempt(client, args.attemptId, (c) => consider(c.new));
    timer = setInterval(() => {
      getTestResult(client, args.attemptId)
        .then((r) => consider(r.answers.find((x) => x.id === draft.id)))
        .catch(() => undefined);
    }, GRADE_POLL_MS);
  });
}
