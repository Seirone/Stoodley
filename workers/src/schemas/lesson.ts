import { z } from 'zod';
import type { LessonContent } from '@stoodley/core';
import { clean, topicField } from './common';

/**
 * Multi-part lesson (design: TutorPodcast "lesson plan" / "lesson view", WebTutor).
 * lesson_parts.content = { blocks: LessonBlock[], exam_tip?, quick_check?: { question, options[], answer_index } }.
 * Block types the apps render: paragraph, bullets, flow (the "Sensory -> STM -> LTM" diagram), definition, example.
 */
const paragraphBlock = z.object({
  type: z.literal('paragraph'),
  text: z.string().describe('2-5 sentences. **bold** marks the key idea; no other markdown.'),
});
const bulletsBlock = z.object({ type: z.literal('bullets'), items: z.array(z.string()).describe('2-6 short items.') });
const flowBlock = z.object({
  type: z.literal('flow'),
  steps: z
    .array(z.object({ label: z.string().describe('Box label (max 30 chars).'), caption: z.string().describe('Under-label (max 40 chars); "" for none.') }))
    .describe('2-5 boxes left to right.'),
  connectors: z.array(z.string()).describe('Arrow labels between boxes (steps.length - 1 items, "" for a plain arrow).'),
});
const definitionBlock = z.object({ type: z.literal('definition'), term: z.string(), definition: z.string() });
const exampleBlock = z.object({ type: z.literal('example'), title: z.string(), text: z.string() });

export const lessonBlockSchema = z.union([paragraphBlock, bulletsBlock, flowBlock, definitionBlock, exampleBlock]);
export type LessonBlock = z.infer<typeof lessonBlockSchema>;

export const lessonOutputSchema = z.object({
  kind: z.literal('lesson'),
  parts: z
    .array(
      z.object({
        title: z.string().describe('Part title, e.g. "The multi-store model" (max 80 chars).'),
        subtitle: z.string().describe('Short subtitle, e.g. "Atkinson & Shiffrin"; "" for none.'),
        est_minutes: z.number().int().describe('Estimated study minutes for this part (5-25).'),
        topic: topicField,
        blocks: z.array(lessonBlockSchema).describe('3-8 blocks that teach this part step by step.'),
        exam_tip: z.string().describe('What the instructor stressed for the exam, from the material; "" when none.'),
        quick_check: z.object({
          question: z.string(),
          options: z.array(z.string()).describe('2-4 options.'),
          answer_index: z.number().int().describe('0-based index of the correct option.'),
        }),
      }),
    )
    .describe('3-7 parts that build on each other, first to last.'),
});
export type LessonOutput = z.infer<typeof lessonOutputSchema>;

/** A lesson_parts row minus user_id / study_set_id. `topic` is informational (lesson_parts has no topic_id). */
export interface LessonPartDraft {
  position: number;
  title: string;
  subtitle: string | null;
  est_minutes: number;
  content: LessonContent;
  topic: string | null;
}

export function toLessonPartDrafts(output: LessonOutput): LessonPartDraft[] {
  const drafts: LessonPartDraft[] = [];
  for (const p of output.parts) {
    const title = clean(p.title, 120);
    if (!title) continue;
    const blocks = p.blocks.map(cleanBlock).filter((b): b is NonNullable<typeof b> => b !== null);
    if (blocks.length === 0) continue;
    const content: LessonContent = { blocks };
    const tip = clean(p.exam_tip, 600);
    if (tip) content.exam_tip = tip;
    const qc = p.quick_check;
    const options = qc.options.map((o) => clean(o, 200)).filter((o): o is string => o !== null);
    const question = clean(qc.question, 400);
    if (question && options.length >= 2 && options.length === qc.options.length && qc.answer_index >= 0 && qc.answer_index < options.length) {
      content.quick_check = { question, options, answer_index: qc.answer_index };
    }
    drafts.push({
      position: drafts.length,
      title,
      subtitle: clean(p.subtitle, 120),
      est_minutes: Math.min(120, Math.max(1, Math.round(p.est_minutes || 10))),
      content,
      topic: clean(p.topic, 80),
    });
  }
  return drafts;
}

function cleanBlock(b: LessonBlock): LessonContent['blocks'][number] | null {
  switch (b.type) {
    case 'paragraph': {
      const text = clean(b.text, 2000);
      return text ? { type: 'paragraph', text } : null;
    }
    case 'bullets': {
      const items = b.items.map((i) => clean(i, 300)).filter((i): i is string => i !== null);
      return items.length ? { type: 'bullets', items } : null;
    }
    case 'flow': {
      const steps = b.steps
        .map((s) => ({ label: clean(s.label, 60), caption: clean(s.caption, 80) ?? '' }))
        .filter((s): s is { label: string; caption: string } => s.label !== null);
      if (steps.length < 2) return null;
      const connectors = Array.from({ length: steps.length - 1 }, (_, i) => clean(b.connectors[i], 40) ?? '');
      return { type: 'flow', steps, connectors };
    }
    case 'definition': {
      const term = clean(b.term, 120);
      const definition = clean(b.definition, 600);
      return term && definition ? { type: 'definition', term, definition } : null;
    }
    case 'example': {
      const text = clean(b.text, 1500);
      return text ? { type: 'example', title: clean(b.title, 120) ?? 'Example', text } : null;
    }
  }
}
