import {
  answerQuizQuestion,
  finishQuizAttempt,
  getCourse,
  getQuiz,
  getQuizResult,
  listQuizAttempts,
  listTopics,
  startQuizAttempt,
  type QuizAnswer,
  type QuizAttempt,
  type QuizQuestion,
  type QuizResult,
  type StoodleyClient,
} from '@stoodley/core';

import { demoResolve, isDemo } from '@/lib/demo';

import { demoQuiz, type QuizData } from './demo';

/** Seconds per question when timed mode is on (same rule as the mobile quiz). */
export const SECONDS_PER_QUESTION = 60;

export async function loadQuiz(c: StoodleyClient, id: string): Promise<QuizData> {
  const { set, questions } = await getQuiz(c, id);
  const [course, topics, attempts] = await Promise.all([
    getCourse(c, set.course_id).catch(() => null),
    listTopics(c, set.course_id).catch(() => []),
    listQuizAttempts(c, id).catch(() => []),
  ]);
  const scores = attempts.filter((a) => a.finished_at && a.score_percent !== null).map((a) => a.score_percent as number);
  return { set, courseName: course?.name ?? '', topics, questions, bestPercent: scores.length ? Math.max(...scores) : null };
}

export async function beginAttempt(c: StoodleyClient, setId: string, timed: boolean, count: number): Promise<QuizAttempt> {
  if (isDemo) {
    return demoResolve(
      { id: 'demo-attempt', user_id: 'demo', study_set_id: setId, timed, time_limit_seconds: timed ? count * SECONDS_PER_QUESTION : null, question_count: count, correct_count: null, score_percent: null, duration_seconds: null, started_at: new Date().toISOString(), finished_at: null } as QuizAttempt,
      150,
    );
  }
  return startQuizAttempt(c, setId, timed ? { timed: true, time_limit_seconds: count * SECONDS_PER_QUESTION } : { timed: false });
}

export async function recordAnswer(c: StoodleyClient, args: { attemptId: string; question: QuizQuestion; selected: number; timeMs: number }): Promise<boolean> {
  if (isDemo) return demoResolve(args.selected === args.question.correct_index, 120);
  const row = await answerQuizQuestion(c, { attempt_id: args.attemptId, question_id: args.question.id, selected_index: args.selected, time_ms: args.timeMs });
  return row.is_correct;
}

/** Demo mode keeps the last finished session in memory so the results page can show it. */
let demoLast: QuizResult | null = null;

export interface FinishArgs {
  attempt: QuizAttempt;
  questions: QuizQuestion[];
  answers: Record<string, { selected: number; correct: boolean }>;
  seconds: number;
}

function buildDemoResult({ attempt, questions, answers, seconds }: FinishArgs, names: Map<string | null, string>): QuizResult {
  const now = new Date().toISOString();
  const groups = new Map<string | null, { correct: number; total: number }>();
  const wrong: QuizResult['wrong'] = [];
  let right = 0;
  for (const q of questions) {
    const a = answers[q.id];
    const g = groups.get(q.topic_id) ?? { correct: 0, total: 0 };
    g.total++;
    if (a?.correct) {
      g.correct++;
      right++;
    }
    groups.set(q.topic_id, g);
    if (a && !a.correct) {
      const row: QuizAnswer = { id: `demo-answer-${q.id}`, user_id: 'demo', attempt_id: attempt.id, question_id: q.id, selected_index: a.selected, is_correct: false, time_ms: null, answered_at: now };
      wrong.push({ question: q, answer: row });
    }
  }
  const percent = questions.length ? Math.round((right / questions.length) * 100) : 0;
  return {
    attempt: { ...attempt, question_count: questions.length, correct_count: right, score_percent: percent, duration_seconds: seconds, finished_at: now },
    by_topic: [...groups.entries()].map(([topic_id, g]) => ({ topic_id, name: names.get(topic_id) ?? null, ...g })),
    wrong,
  };
}

/** Scores the attempt (server side, or in memory in demo mode) and returns its id. */
export async function finishAttempt(c: StoodleyClient, args: FinishArgs): Promise<string> {
  if (isDemo) {
    demoLast = buildDemoResult(args, new Map(demoQuiz.topics.map((t) => [t.id as string | null, t.name])));
    return demoResolve(args.attempt.id, 200);
  }
  await finishQuizAttempt(c, args.attempt.id);
  return args.attempt.id;
}

export interface QuizResultsData {
  quiz: QuizData;
  result: QuizResult;
  /** Best score from the other finished attempts, if any. */
  previousBest: number | null;
}

/** Latest finished attempt for the quiz, or the one named by `attemptId`. */
export async function loadQuizResults(c: StoodleyClient, quizId: string, attemptId: string | null): Promise<QuizResultsData> {
  const quiz = await loadQuiz(c, quizId);
  const attempts = await listQuizAttempts(c, quizId);
  const finished = attempts.filter((a) => a.finished_at);
  const target = attemptId ? finished.find((a) => a.id === attemptId) : finished[0];
  if (!target) throw new Error('No finished attempt for this quiz yet.');
  const result = await getQuizResult(c, target.id);
  const others = finished.filter((a) => a.id !== target.id && a.score_percent !== null).map((a) => a.score_percent as number);
  return { quiz, result, previousBest: others.length ? Math.max(...others) : null };
}

/** Demo fixture: the session just finished, or a canned 11 / 15 attempt when the page is opened directly. */
export function demoQuizResults(): QuizResultsData {
  if (demoLast) return { quiz: demoQuiz, result: demoLast, previousBest: demoQuiz.bestPercent };
  const answers: FinishArgs['answers'] = {};
  demoQuiz.questions.forEach((q, i) => {
    const ok = i % 4 !== 3;
    answers[q.id] = { selected: ok ? q.correct_index : (q.correct_index + 1) % q.choices.length, correct: ok };
  });
  const attempt = { id: 'demo-attempt', user_id: 'demo', study_set_id: demoQuiz.set.id, timed: false, time_limit_seconds: null, question_count: null, correct_count: null, score_percent: null, duration_seconds: null, started_at: new Date().toISOString(), finished_at: null } as QuizAttempt;
  const result = buildDemoResult({ attempt, questions: demoQuiz.questions, answers, seconds: 412 }, new Map(demoQuiz.topics.map((t) => [t.id as string | null, t.name])));
  return { quiz: demoQuiz, result, previousBest: demoQuiz.bestPercent };
}
