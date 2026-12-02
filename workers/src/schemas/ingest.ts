import { z } from 'zod';
import { clean } from './common';

/** Vision transcription of photo scans or scanned PDF pages (one entry per page/photo given). */
export const pageTranscriptionSchema = z.object({
  pages: z
    .array(
      z.object({
        page: z.number().int().describe('The page / photo number given in the request.'),
        text: z
          .string()
          .describe('Faithful transcription in reading order. Describe diagrams in one bracketed line, e.g. [Diagram: ...]. "" when blank.'),
      }),
    )
    .describe('One entry per page or photo, in order.'),
});
export type PageTranscription = z.infer<typeof pageTranscriptionSchema>;

/** Topic chips for a processed material (topics table; quiz-setup / focus chips). */
export const topicExtractionSchema = z.object({
  topics: z
    .array(z.object({ name: z.string().describe('2-5 word topic name in Title case (max 60 chars).') }))
    .describe('3-8 main topics of this material, most important first.'),
});
export type TopicExtraction = z.infer<typeof topicExtractionSchema>;

/** Clean, dedupe (case-insensitive) and cap topic names. */
export function toTopicNames(output: TopicExtraction, max = 8): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const t of output.topics) {
    const name = clean(t.name.replace(/\s+/g, ' '), 80);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    names.push(name);
    if (names.length >= max) break;
  }
  return names;
}
