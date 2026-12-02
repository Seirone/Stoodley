import { z } from 'zod';
import { clean } from './common';

/**
 * Two-host podcast script. Host 1 explains (warm), host 2 asks (bright) - design TutorPodcast "Sam" / "Jo".
 * After TTS the builder stores podcasts.script = [{ speaker: 1|2, text, start_seconds }].
 */
export const podcastScriptOutputSchema = z.object({
  kind: z.literal('podcast'),
  title: z.string().describe('Episode title, e.g. "Cellular Respiration, Explained" (max 80 chars).'),
  lines: z
    .array(
      z.object({
        speaker: z.number().int().describe('1 = host 1 (explains), 2 = host 2 (asks, reacts, summarises).'),
        text: z.string().describe('What the host says: 1-4 spoken sentences, no stage directions, no markdown.'),
      }),
    )
    .describe('The whole conversation in order, alternating naturally between the hosts.'),
});
export type PodcastScriptOutput = z.infer<typeof podcastScriptOutputSchema>;

export interface PodcastLineDraft {
  speaker: 1 | 2;
  text: string;
}

/** ~150 spoken words per minute. */
export const WORDS_PER_MINUTE = 150;

/** Clean lines; speaker is 1 or 2; merge consecutive lines from the same host; drop empty text. */
export function toPodcastLines(output: PodcastScriptOutput): PodcastLineDraft[] {
  const lines: PodcastLineDraft[] = [];
  for (const l of output.lines) {
    const text = clean(l.text.replace(/\[[^\]]*\]|\*+/g, ' ').replace(/\s+/g, ' '), 1500);
    if (!text) continue;
    const speaker: 1 | 2 = l.speaker === 2 ? 2 : 1;
    const prev = lines[lines.length - 1];
    if (prev && prev.speaker === speaker && prev.text.length + text.length < 1200) {
      prev.text = `${prev.text} ${text}`;
    } else {
      lines.push({ speaker, text });
    }
  }
  return lines;
}
