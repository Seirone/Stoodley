import { z } from 'zod';
import { clean, topicField } from './common';

export const writtenTestOutputSchema = z.object({
  kind: z.literal('written_test'),
  questions: z
    .array(
      z.object({
        prompt: z.string().describe('Free-response question that needs a few sentences to answer (max 600 chars).'),
        points: z.number().int().describe('Points for the question, usually 10 (5-20).'),
        hint: z.string().describe('A nudge that does not give the answer away; "" for none.'),
        model_answer: z.string().describe('A full-marks answer in 2-6 sentences, using only the material.'),
        rubric: z
          .array(
            z.object({
              point: z.string().describe('One key point a full answer must make.'),
              points: z.number().int(),
            }),
          )
          .describe('2-5 key points; their points add up to the question points.'),
        topic: topicField,
      }),
    )
    .describe('Exactly the requested number of questions.'),
});
export type WrittenTestOutput = z.infer<typeof writtenTestOutputSchema>;

/** test_questions.rubric shape (the grader's key points). */
export interface TestRubric {
  key_points: { point: string; points: number }[];
}

/** A test_questions row minus user_id / study_set_id / topic_id. */
export interface TestQuestionDraft {
  position: number;
  prompt: string;
  points: number;
  hint: string | null;
  model_answer: string;
  rubric: TestRubric;
  topic: string | null;
}

export function toTestQuestionDrafts(output: WrittenTestOutput, maxCount: number): TestQuestionDraft[] {
  const drafts: TestQuestionDraft[] = [];
  for (const q of output.questions) {
    const prompt = clean(q.prompt, 2000);
    const modelAnswer = clean(q.model_answer, 4000);
    if (!prompt || !modelAnswer) continue;
    const points = Math.min(100, Math.max(1, Math.round(q.points || 10)));
    const keyPoints = q.rubric
      .map((r) => ({ point: clean(r.point, 400), points: Math.max(0, Math.round(r.points)) }))
      .filter((r): r is { point: string; points: number } => r.point !== null)
      .slice(0, 8);
    drafts.push({
      position: drafts.length,
      prompt,
      points,
      hint: clean(q.hint, 500),
      model_answer: modelAnswer,
      rubric: { key_points: rescale(keyPoints, points) },
      topic: clean(q.topic, 80),
    });
    if (drafts.length >= maxCount) break;
  }
  return drafts;
}

/** Make rubric points add up to the question's points (keeps proportions; remainder to the first point). */
export function rescale(points: { point: string; points: number }[], total: number): { point: string; points: number }[] {
  if (points.length === 0) return points;
  const sum = points.reduce((n, p) => n + p.points, 0);
  if (sum === total) return points;
  const scaled = points.map((p) => ({
    point: p.point,
    points: sum > 0 ? Math.floor((p.points * total) / sum) : Math.floor(total / points.length),
  }));
  const diff = total - scaled.reduce((n, p) => n + p.points, 0);
  if (scaled[0]) scaled[0].points += diff;
  return scaled;
}
