import type { Json } from '@stoodley/core';
import { callStructured, sumUsage, systemBlocks } from '../lib/claude';
import type { WorkerDeps } from '../lib/deps';
import { embedQuery, toPgVector } from '../lib/embeddings';
import { permanent } from '../lib/errors';
import type { JobHandle } from '../lib/jobs';
import { formatSourceLabel, type MaterialKind } from '../lib/sources';
import { GRADER_SYSTEM, gradingUserPrompt } from '../prompts';
import { gradingOutputSchema, toGradeResult } from '../schemas';

const EXCERPT_COUNT = 4;

interface MatchedChunk {
  material_id: string;
  material_title: string;
  content: string;
  page: number | null;
  start_seconds: number | null;
}

/** Course excerpts relevant to the question. Grounding is optional: any failure means no excerpts. */
async function groundingExcerpts(deps: WorkerDeps, courseId: string, prompt: string): Promise<{ label: string; text: string }[]> {
  try {
    const vector = await embedQuery(deps.voyage, prompt);
    const { data, error } = await deps.db.rpc('match_chunks', {
      query_embedding: toPgVector(vector),
      p_course_id: courseId,
      match_count: EXCERPT_COUNT,
    });
    if (error) throw new Error(error.message);
    const chunks = (data ?? []) as MatchedChunk[];
    if (chunks.length === 0) return [];
    const ids = [...new Set(chunks.map((c) => c.material_id))];
    const { data: mats } = await deps.db.from('materials').select('id, kind, title').in('id', ids);
    const byId = new Map((mats ?? []).map((m) => [m.id, m]));
    return chunks.map((c) => {
      const m = byId.get(c.material_id);
      const title = m?.title ?? c.material_title;
      const label = m ? formatSourceLabel(title, m.kind as MaterialKind, c.page, c.start_seconds) : title;
      return { label, text: c.content };
    });
  } catch (err) {
    console.warn(JSON.stringify({ event: 'grading_grounding_failed', message: err instanceof Error ? err.message.slice(0, 300) : String(err) }));
    return [];
  }
}

/** grade_test_answer (docs/ai-pipeline.md 5.5). */
export async function gradeAnswerJob(deps: WorkerDeps, job: JobHandle<'grade_test_answer'>): Promise<Json> {
  const { db } = deps;
  const { data: answer, error } = await db.from('test_answers').select('*').eq('id', job.input.test_answer_id).maybeSingle();
  if (error) throw new Error(`load answer: ${error.message}`);
  if (!answer) throw permanent('not_found', 'answer no longer exists');
  if (answer.status === 'graded') return { skipped: 'already_graded' };
  if (answer.status !== 'submitted') throw permanent('invalid_settings', `answer is ${answer.status}, not submitted`);

  const [{ data: question }, { data: attempt }] = await Promise.all([
    db.from('test_questions').select('prompt, points, model_answer, rubric').eq('id', answer.question_id).maybeSingle(),
    db.from('test_attempts').select('study_set_id').eq('id', answer.attempt_id).maybeSingle(),
  ]);
  if (!question || !attempt) throw permanent('not_found', 'question or attempt no longer exists');
  const { data: set } = await db.from('study_sets').select('course_id').eq('id', attempt.study_set_id).maybeSingle();
  if (!set) throw permanent('not_found', 'study set no longer exists');

  await job.progress(15, 'Reading your answer', { force: true });
  const excerpts = await groundingExcerpts(deps, set.course_id, question.prompt);

  const rubricRaw = (question.rubric as { key_points?: { point: string; points: number }[] } | null)?.key_points;
  const rubric = Array.isArray(rubricRaw) ? rubricRaw : [];

  await job.progress(35, 'Grading', { force: true });
  const res = await callStructured(
    {
      route: 'grade',
      system: systemBlocks(GRADER_SYSTEM),
      messages: [
        {
          role: 'user',
          content: gradingUserPrompt({
            question: question.prompt,
            points: question.points,
            rubric,
            modelAnswer: question.model_answer,
            answer: answer.answer_text,
            excerpts,
          }),
        },
      ],
      schema: gradingOutputSchema,
    },
    { client: deps.claude, onUsage: deps.onUsage, meta: { job_id: job.id } },
  );
  const { score, feedback } = toGradeResult(res.data, question.points, question.model_answer);

  const { data: updated, error: updateError } = await db
    .from('test_answers')
    .update({ score, feedback: feedback as unknown as Json, graded_at: new Date().toISOString(), status: 'graded' })
    .eq('id', answer.id)
    .eq('status', 'submitted')
    .select('id');
  if (updateError) throw new Error(`save grade: ${updateError.message}`);
  if (!updated || updated.length === 0) {
    // Deleted mid-run, or another run graded it first.
    const { data: now } = await db.from('test_answers').select('status').eq('id', answer.id).maybeSingle();
    if (now?.status === 'graded') return { skipped: 'already_graded' };
    throw permanent('not_found', 'answer was deleted while grading');
  }
  return { score, usage: sumUsage(res.usage) };
}
