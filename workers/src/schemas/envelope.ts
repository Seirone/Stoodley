import { z } from 'zod';
import { flashcardsOutputSchema } from './flashcards';
import { lessonOutputSchema } from './lesson';
import { notesOutputSchema } from './notes';
import { podcastScriptOutputSchema } from './podcast';
import { quizOutputSchema } from './quiz';
import { writtenTestOutputSchema } from './written-test';

/**
 * ONE output format shared by every study-set generator (and the podcast script).
 *
 * Why: `output_config.format` is part of the prompt-cache key - a different format invalidates the
 * cache. With one shared envelope, every job of a "Generate N study sets" batch sends the same
 * tools/system/format/material prefix, so the material is written to the cache once and read by the
 * others. The per-request instruction (after the cache breakpoint) tells Claude which `kind` to produce;
 * lib/generation.ts checks it. Uses one union parameter (`result`) of the 16 allowed.
 */
export const studyOutputEnvelopeSchema = z.object({
  result: z.union([
    notesOutputSchema,
    flashcardsOutputSchema,
    quizOutputSchema,
    writtenTestOutputSchema,
    lessonOutputSchema,
    podcastScriptOutputSchema,
  ]),
});
export type StudyOutputEnvelope = z.infer<typeof studyOutputEnvelopeSchema>;
export type StudyOutput = StudyOutputEnvelope['result'];

export type GeneratedKind = StudyOutput['kind'];
export type StudyOutputOf<K extends GeneratedKind> = Extract<StudyOutput, { kind: K }>;

/** Per-kind schemas, for the fallback path when the shared envelope cannot be compiled. */
export const studyOutputSchemas = {
  notes: notesOutputSchema,
  flashcards: flashcardsOutputSchema,
  quiz: quizOutputSchema,
  written_test: writtenTestOutputSchema,
  lesson: lessonOutputSchema,
  podcast: podcastScriptOutputSchema,
} as const satisfies { [K in GeneratedKind]: z.ZodType<StudyOutputOf<K>> };
