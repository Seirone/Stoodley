import { z } from 'zod';
import type { TestFeedback } from '@stoodley/core';
import { clean, cleanRequired } from './common';

/** Written-test grading (design QuizTest "Feedback · Q2 8/10"). */
export const gradingOutputSchema = z.object({
  score: z.number().describe('Points awarded, from 0 to the question points, in steps of 0.5.'),
  summary: z.string().describe('One encouraging sentence on the overall answer, e.g. "Strong answer! ..."'),
  detail: z.string().describe('One or two sentences on what to add for full marks; "" when full marks.'),
  got_right: z.array(z.string()).describe('Key points the answer got right (short, specific).'),
  missed: z.array(z.string()).describe('Key points missing or wrong (short, specific); [] when none.'),
  model_answer: z.string().describe('A full-marks answer in 2-6 sentences.'),
});
export type GradingOutput = z.infer<typeof gradingOutputSchema>;

/** -> test_answers.score + test_answers.feedback. Score clamped to [0, points] and rounded to 0.5. */
export function toGradeResult(output: GradingOutput, points: number, fallbackModelAnswer: string): { score: number; feedback: TestFeedback } {
  const raw = Number.isFinite(output.score) ? output.score : 0;
  const score = Math.min(points, Math.max(0, Math.round(raw * 2) / 2));
  const list = (items: string[]) =>
    items
      .map((i) => clean(i, 300))
      .filter((i): i is string => i !== null)
      .slice(0, 8);
  const feedback: TestFeedback = {
    summary: cleanRequired(output.summary, 400, score >= points ? 'Full marks!' : 'Answer reviewed.'),
    got_right: list(output.got_right),
    missed: list(output.missed),
    model_answer: cleanRequired(output.model_answer, 4000, fallbackModelAnswer),
  };
  const detail = clean(output.detail, 600);
  if (detail) feedback.detail = detail;
  return { score, feedback };
}
