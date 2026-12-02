import { z } from 'zod';
import type { NotesContent } from '@stoodley/core';
import { resolveSourceRef, type SourceMaterial } from '../lib/sources';
import { clean, cleanRequired, sourceRefSchema } from './common';

/** Structured notes: PDF summary, lecture notes and video summary all use this (study_sets.content). */
export const notesOutputSchema = z.object({
  kind: z.literal('notes'),
  summary: z.string().describe('3-5 sentence overview (TL;DR) of the material.'),
  key_points: z.array(z.string()).describe('5-10 key takeaways, one sentence each.'),
  sections: z
    .array(
      z.object({
        title: z.string().describe('Section heading (max 80 chars).'),
        body: z.string().describe('Notes for this section: short paragraphs and "- " bullet lines. Max ~1200 chars.'),
        source: sourceRefSchema,
        exam_hint: z
          .string()
          .describe('What the instructor flagged as likely exam material for this section (e.g. a bookmark); "" when none.'),
      }),
    )
    .describe('3-12 sections in the order of the material.'),
  key_terms: z
    .array(z.object({ term: z.string(), definition: z.string().describe('One or two sentences.') }))
    .describe('6-20 key terms with definitions taken from the material.'),
});
export type NotesOutput = z.infer<typeof notesOutputSchema>;

/** -> study_sets.content (NotesContent) + item_count (= number of sections). */
export function toNotesContent(output: NotesOutput, materials: SourceMaterial[]): { content: NotesContent; itemCount: number } {
  const sections: NotesContent['sections'] = [];
  for (const s of output.sections) {
    const title = clean(s.title, 120);
    const body = clean(s.body, 4000);
    if (!title || !body) continue;
    const src = resolveSourceRef(materials, s.source);
    const section: NotesContent['sections'][number] = { title, body };
    if (src.page !== null) section.page = src.page;
    if (src.startSeconds !== null) section.start_seconds = src.startSeconds;
    const hint = clean(s.exam_hint, 500);
    if (hint) section.exam_hint = hint;
    sections.push(section);
  }
  const content: NotesContent = {
    summary: cleanRequired(output.summary, 2000),
    key_points: output.key_points
      .map((p) => clean(p, 400))
      .filter((p): p is string => p !== null)
      .slice(0, 15),
    sections,
    key_terms: output.key_terms
      .map((t) => ({ term: clean(t.term, 120), definition: clean(t.definition, 600) }))
      .filter((t): t is { term: string; definition: string } => t.term !== null && t.definition !== null)
      .slice(0, 40),
  };
  return { content, itemCount: sections.length };
}
