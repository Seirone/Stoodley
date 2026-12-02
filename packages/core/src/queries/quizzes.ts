import type { StoodleyClient } from '../client';
import { quizStartSchema, type QuizStartInput } from '../schemas';
import type { QuizAnswer, QuizAttempt, QuizQuestion, StudySet, Topic } from '../types';
import { parseInput, unwrap, unwrapList } from './_util';

export async function getQuiz(client: StoodleyClient, setId: string): Promise<{ set: StudySet; questions: QuizQuestion[] }> {
  const set = unwrap(await client.from('study_sets').select('*').eq('id', setId).single());
  const rows = unwrapList(await client.from('quiz_questions').select('*').eq('study_set_id', setId).order('position'));
  return { set, questions: rows as unknown as QuizQuestion[] };
}

export async function startQuizAttempt(
  client: StoodleyClient,
  setId: string,
  input: QuizStartInput = {},
): Promise<QuizAttempt> {
  const v = parseInput(quizStartSchema, input);
  return unwrap(
    await client
      .from('quiz_attempts')
      .insert({ study_set_id: setId, timed: v.timed, time_limit_seconds: v.timed ? (v.time_limit_seconds ?? null) : null })
      .select('*')
      .single(),
  );
}

/** Record one answer. `selectedIndex` null = timed out / skipped. is_correct is computed by a database trigger. */
export async function answerQuizQuestion(
  client: StoodleyClient,
  args: { attempt_id: string; question_id: string; selected_index: number | null; time_ms?: number },
): Promise<QuizAnswer> {
  return unwrap(
    await client
      .from('quiz_answers')
      .insert({
        attempt_id: args.attempt_id,
        question_id: args.question_id,
        selected_index: args.selected_index,
        time_ms: args.time_ms,
      })
      .select('*')
      .single(),
  );
}

export interface QuizResult {
  attempt: QuizAttempt;
  by_topic: { topic_id: string | null; name: string | null; correct: number; total: number }[];
  /** "Review wrong answers" */
  wrong: { question: QuizQuestion; answer: QuizAnswer }[];
}

/** Scores the attempt on the server (idempotent) and returns the full result. */
export async function finishQuizAttempt(client: StoodleyClient, attemptId: string): Promise<QuizResult> {
  unwrap(await client.rpc('finish_quiz_attempt', { p_attempt_id: attemptId }));
  return getQuizResult(client, attemptId);
}

export async function getQuizResult(client: StoodleyClient, attemptId: string): Promise<QuizResult> {
  const attempt = unwrap(await client.from('quiz_attempts').select('*').eq('id', attemptId).single());
  const answers = unwrapList(await client.from('quiz_answers').select('*').eq('attempt_id', attemptId));
  const questions = (
    unwrapList(await client.from('quiz_questions').select('*').eq('study_set_id', attempt.study_set_id).order('position')) as unknown as QuizQuestion[]
  );
  const topicIds = [...new Set(questions.map((q) => q.topic_id).filter((t): t is string => !!t))];
  const topics: Topic[] = topicIds.length ? unwrapList(await client.from('topics').select('*').in('id', topicIds)) : [];
  const topicName = new Map(topics.map((t) => [t.id, t.name]));

  const answerByQuestion = new Map(answers.map((a) => [a.question_id, a]));
  const groups = new Map<string | null, { correct: number; total: number }>();
  const wrong: QuizResult['wrong'] = [];
  for (const q of questions) {
    const a = answerByQuestion.get(q.id);
    const g = groups.get(q.topic_id) ?? { correct: 0, total: 0 };
    g.total++;
    if (a?.is_correct) g.correct++;
    groups.set(q.topic_id, g);
    if (a && !a.is_correct) wrong.push({ question: q, answer: a });
  }
  const by_topic = [...groups.entries()].map(([topic_id, g]) => ({
    topic_id,
    name: topic_id ? (topicName.get(topic_id) ?? null) : null,
    ...g,
  }));
  return { attempt, by_topic, wrong };
}

export async function listQuizAttempts(client: StoodleyClient, setId: string): Promise<QuizAttempt[]> {
  return unwrapList(await client.from('quiz_attempts').select('*').eq('study_set_id', setId).order('started_at', { ascending: false }));
}
