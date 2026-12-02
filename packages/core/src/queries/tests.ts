import type { StoodleyClient } from '../client';
import { testAnswerTextSchema } from '../schemas';
import type { StudySet, TestAnswer, TestAttempt, TestQuestion } from '../types';
import { parseInput, unwrap, unwrapList } from './_util';

export async function getTest(client: StoodleyClient, setId: string): Promise<{ set: StudySet; questions: TestQuestion[] }> {
  const set = unwrap(await client.from('study_sets').select('*').eq('id', setId).single());
  const questions = unwrapList(await client.from('test_questions').select('*').eq('study_set_id', setId).order('position'));
  return { set, questions };
}

export async function startTestAttempt(client: StoodleyClient, setId: string, timeLimitSeconds?: number): Promise<TestAttempt> {
  return unwrap(
    await client
      .from('test_attempts')
      .insert({ study_set_id: setId, time_limit_seconds: timeLimitSeconds ?? null })
      .select('*')
      .single(),
  );
}

/**
 * Autosave a draft answer (insert or update). Throws 'answer_locked' once submitted.
 * Done as select + insert/update rather than upsert because clients may only update answer_text.
 */
export async function saveTestDraft(
  client: StoodleyClient,
  args: { attempt_id: string; question_id: string; text: string },
): Promise<TestAnswer> {
  const text = parseInput(testAnswerTextSchema, args.text);
  const existing = unwrapList(
    await client.from('test_answers').select('id').eq('attempt_id', args.attempt_id).eq('question_id', args.question_id),
  );
  const row = existing[0]
    ? unwrap(await client.from('test_answers').update({ answer_text: text }).eq('id', existing[0].id).select('*').single())
    : unwrap(
        await client
          .from('test_answers')
          .insert({ attempt_id: args.attempt_id, question_id: args.question_id, answer_text: text })
          .select('*')
          .single(),
      );
  return row as unknown as TestAnswer;
}

/** Locks the answer and queues AI grading. Returns the grading job id. Watch the row via watchTestAttempt. */
export async function submitTestAnswer(client: StoodleyClient, answerId: string): Promise<{ job_id: string }> {
  const job_id = unwrap(await client.rpc('submit_test_answer', { p_answer_id: answerId }));
  return { job_id };
}

export async function getTestResult(
  client: StoodleyClient,
  attemptId: string,
): Promise<{ attempt: TestAttempt; answers: TestAnswer[] }> {
  const attempt = unwrap(await client.from('test_attempts').select('*').eq('id', attemptId).single());
  const answers = unwrapList(await client.from('test_answers').select('*').eq('attempt_id', attemptId));
  return { attempt, answers: answers as unknown as TestAnswer[] };
}

export async function listTestAttempts(client: StoodleyClient, setId: string): Promise<TestAttempt[]> {
  return unwrapList(await client.from('test_attempts').select('*').eq('study_set_id', setId).order('started_at', { ascending: false }));
}
