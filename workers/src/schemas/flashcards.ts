import { z } from 'zod';
import { clean, topicField } from './common';

export const flashcardsOutputSchema = z.object({
  kind: z.literal('flashcards'),
  cards: z
    .array(
      z.object({
        front: z.string().describe('Question or cue (max 300 chars). One idea per card.'),
        back: z.string().describe('Answer (max 600 chars).'),
        explanation: z.string().describe('Why the answer is right, grounded in the material (max 400 chars); "" when obvious.'),
        memory_tip: z.string().describe('Short mnemonic or memory hook (max 120 chars); "" when none fits.'),
        topic: topicField,
      }),
    )
    .describe('Exactly the requested number of cards.'),
});
export type FlashcardsOutput = z.infer<typeof flashcardsOutputSchema>;

/** A flashcards row minus user_id / study_set_id / topic_id (the builder resolves `topic` to topic_id). */
export interface FlashcardDraft {
  position: number;
  front: string;
  back: string;
  explanation: string | null;
  memory_tip: string | null;
  topic: string | null;
}

/** Clamp to the column limits, drop empty cards and duplicate fronts, cap at `maxCount`. */
export function toFlashcardDrafts(output: FlashcardsOutput, maxCount: number): FlashcardDraft[] {
  const seen = new Set<string>();
  const drafts: FlashcardDraft[] = [];
  for (const c of output.cards) {
    const front = clean(c.front, 1000);
    const back = clean(c.back, 2000);
    if (!front || !back) continue;
    const key = front.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    drafts.push({
      position: drafts.length,
      front,
      back,
      explanation: clean(c.explanation, 2000),
      memory_tip: clean(c.memory_tip, 500),
      topic: clean(c.topic, 80),
    });
    if (drafts.length >= maxCount) break;
  }
  return drafts;
}
