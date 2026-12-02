import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages';
import { z } from 'zod';
import { GENERATOR_SYSTEM } from '../prompts/generator-system';
import { studyOutputEnvelopeSchema, studyOutputSchemas, type GeneratedKind, type StudyOutputOf } from '../schemas/envelope';
import { callStructured, systemBlocks, type CacheTtl, type CallOptions, type UsageRecord } from './claude';
import { permanent, transient } from './errors';
import { GENERATE_MAX_TOKENS } from './models';
import { renderSourceBlocks, type SourceMaterial } from './sources';

/**
 * The one Claude call behind every study set (notes, flashcards, quiz, written_test, lesson) and the
 * podcast script. Request layout, in cache order:
 *
 *   system   GENERATOR_SYSTEM                                  (frozen, shared by all kinds)
 *   format   studyOutputEnvelopeSchema                         (shared by all kinds)
 *   user[0]  <material> blocks ... [cache_control on the last]  (identical for every job of a batch)
 *            task instructions for this kind                     (varies; after the breakpoint)
 *
 * Model/effort/thinking come from AI_ROUTES.generate and are the same for all kinds, so the second
 * and later jobs of a batch read the material from the cache instead of paying for it again.
 */

export interface GenerateInput<K extends GeneratedKind> {
  kind: K;
  /** Ready materials, already passed through budgetSources(). Same array (same order) for a whole batch. */
  sources: SourceMaterial[];
  /** Output of the matching prompts/instructions.ts function. */
  instructions: string;
  /** Number of study sets in the batch (jobs.batch_id): 3+ uses the 1-hour cache TTL. */
  batchSize?: number;
}

export interface GenerateResult<K extends GeneratedKind> {
  output: StudyOutputOf<K>;
  usage: UsageRecord[];
  cacheTtl: CacheTtl;
}

/** 5-minute TTL keeps a serial batch warm (each job reads, which refreshes it); 1 hour for big batches. */
export function cacheTtlForBatch(batchSize = 1): CacheTtl {
  return batchSize >= 3 ? '1h' : '5m';
}

export function buildGenerationMessages(sources: SourceMaterial[], instructions: string, ttl: CacheTtl): BetaMessageParam[] {
  return [{ role: 'user', content: [...renderSourceBlocks(sources, ttl), { type: 'text', text: instructions }] }];
}

export async function generateStudyOutput<K extends GeneratedKind>(input: GenerateInput<K>, options: CallOptions): Promise<GenerateResult<K>> {
  if (input.sources.length === 0 || input.sources.every((s) => s.chunks.length === 0)) {
    throw permanent('materials_failed', 'no processed material text to generate from');
  }
  const cacheTtl = cacheTtlForBatch(input.batchSize);
  const messages = buildGenerationMessages(input.sources, input.instructions, cacheTtl);
  const base = {
    route: 'generate' as const,
    system: systemBlocks(GENERATOR_SYSTEM),
    messages,
    maxTokens: GENERATE_MAX_TOKENS[input.kind],
  };
  const usage: UsageRecord[] = [];
  const meta = { ...options.meta, kind: input.kind };

  let schema: z.ZodType<{ result: { kind: string } }> = studyOutputEnvelopeSchema;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await callStructured({ ...base, schema }, { ...options, meta });
      usage.push(...res.usage);
      if (res.data.result.kind === input.kind) {
        return { output: res.data.result as StudyOutputOf<K>, usage, cacheTtl };
      }
      // Wrong kind from the shared envelope: ask once more (a cache read), then give up for this attempt.
      if (attempt === 2) break;
    } catch (err) {
      // Safety valve: if the shared envelope ever exceeds the grammar limits, fall back to the per-kind
      // schema. Correct output, but this batch loses the shared material cache.
      if (attempt === 1 && err instanceof Anthropic.BadRequestError && /too complex|schema/i.test(err.message)) {
        console.warn(JSON.stringify({ event: 'envelope_schema_rejected', kind: input.kind, message: err.message.slice(0, 300) }));
        schema = z.object({ result: studyOutputSchemas[input.kind] as z.ZodType<{ kind: string }> });
        continue;
      }
      throw err;
    }
  }
  throw transient('generation_failed', `expected a ${input.kind} result`);
}
