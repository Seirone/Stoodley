import { podcastInstructions, type TaskContext } from '../prompts';
import { toPodcastLines, WORDS_PER_MINUTE, type PodcastLineDraft } from '../schemas';
import { generateStudyOutput, type GenerateResult } from '../lib/generation';
import { transient } from '../lib/errors';
import { voiceInfo } from '../lib/voices';
import type { CallOptions } from '../lib/claude';
import type { SourceMaterial } from '../lib/sources';

/** Accepted spoken length: 60-140% of the requested minutes at ~150 words per minute. */
export const WORD_COUNT_RANGE = { min: 0.6, max: 1.4 } as const;

export const countWords = (lines: { text: string }[]): number => lines.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0);

export interface PodcastScriptInput {
  sources: SourceMaterial[];
  ctx: TaskContext;
  settings: { length_minutes: 5 | 10 | 20; style: 'casual_chat' | 'deep_dive' | 'exam_review'; focus_topics: string[] };
  host1Voice: string;
  host2Voice: string;
  batchSize: number;
}

export interface PodcastScript {
  title: string;
  lines: PodcastLineDraft[];
  generation: GenerateResult<'podcast'>;
}

/**
 * Step 1: the script, through the same generateStudyOutput request prefix as every other generator
 * (system + envelope format + material blocks), so a batch shares one prompt-cache entry.
 */
export async function generatePodcastScript(input: PodcastScriptInput, options: CallOptions): Promise<PodcastScript> {
  const instructions = podcastInstructions(input.ctx, input.settings, {
    host1: voiceInfo(input.host1Voice, 1),
    host2: voiceInfo(input.host2Voice, 2),
  });
  const generation = await generateStudyOutput({ kind: 'podcast', sources: input.sources, instructions, batchSize: input.batchSize }, options);
  const lines = toPodcastLines(generation.output);
  const words = countWords(lines);
  const expected = input.settings.length_minutes * WORDS_PER_MINUTE;
  if (lines.length === 0 || words < expected * WORD_COUNT_RANGE.min || words > expected * WORD_COUNT_RANGE.max) {
    throw transient('generation_failed', `podcast script has ${words} words, expected about ${expected} (${input.settings.length_minutes} min)`);
  }
  return { title: generation.output.title, lines, generation };
}
