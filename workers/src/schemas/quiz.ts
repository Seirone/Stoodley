import { z } from 'zod';
import { resolveSourceRef, type SourceMaterial } from '../lib/sources';
import { clean, sourceRefSchema, topicField } from './common';

export const quizOutputSchema = z.object({
  kind: z.literal('quiz'),
  questions: z
    .array(
      z.object({
        prompt: z.string().describe('The question (max 500 chars).'),
        choices: z
          .array(z.string())
          .describe('Exactly 4 answer options without letter prefixes: one correct, three plausible distractors.'),
        correct_index: z.number().int().describe('0-based index of the correct choice.'),
        explanation: z.string().describe('Why the correct answer is right (and the tempting wrong one wrong), 1-3 sentences.'),
        topic: topicField,
        source: sourceRefSchema,
      }),
    )
    .describe('Exactly the requested number of questions.'),
});
export type QuizOutput = z.infer<typeof quizOutputSchema>;

/** A quiz_questions row minus user_id / study_set_id / topic_id (the builder resolves `topic`). */
export interface QuizQuestionDraft {
  position: number;
  prompt: string;
  choices: string[];
  correct_index: number;
  explanation: string;
  topic: string | null;
  source_material_id: string | null;
  source_page: number | null;
  /** "Lecture 10 slides, p. 8" */
  source_label: string | null;
}

/** Validate choices (2-6, non-empty, distinct), the answer index and the source; drop broken questions. */
export function toQuizQuestionDrafts(output: QuizOutput, materials: SourceMaterial[], maxCount: number): QuizQuestionDraft[] {
  const drafts: QuizQuestionDraft[] = [];
  for (const q of output.questions) {
    const prompt = clean(q.prompt, 2000);
    const explanation = clean(q.explanation, 2000);
    const choices = q.choices
      .map((c) => clean(c.replace(/^\s*[A-F][.)]\s+/, ''), 500))
      .filter((c): c is string => c !== null);
    if (!prompt || !explanation) continue;
    if (choices.length !== q.choices.length || choices.length < 2 || choices.length > 6) continue;
    if (new Set(choices.map((c) => c.toLowerCase())).size !== choices.length) continue;
    if (!Number.isInteger(q.correct_index) || q.correct_index < 0 || q.correct_index >= choices.length) continue;
    const src = resolveSourceRef(materials, q.source);
    drafts.push({
      position: drafts.length,
      prompt,
      choices,
      correct_index: q.correct_index,
      explanation,
      topic: clean(q.topic, 80),
      source_material_id: src.materialId,
      source_page: src.page,
      source_label: src.label,
    });
    if (drafts.length >= maxCount) break;
  }
  return drafts;
}
