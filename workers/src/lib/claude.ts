import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type {
  BetaCacheControlEphemeral,
  BetaJSONOutputFormat,
  BetaMessage,
  BetaMessageParam,
  BetaTextBlockParam,
  BetaUsage,
} from '@anthropic-ai/sdk/resources/beta/messages';
import type { MessageCreateParamsBase } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { z } from 'zod';
import { readEnv } from './env';
import { RefusalError, TruncatedOutputError, transient } from './errors';
import { AI_ROUTES, FALLBACK_BETA, FALLBACKS, PRICING_PER_MTOK, type AiRoute } from './models';

/**
 * Claude wrapper shared by every worker and by the apps/web tutor route.
 *
 * - Official SDK, beta namespace (needed for the server-side refusal `fallbacks` parameter).
 * - Adaptive thinking (Claude Opus 5.5 always thinks), explicit `output_config.effort` per route.
 * - Streaming for every call (long inputs/outputs; avoids HTTP timeouts); `finalMessage()` collects it.
 * - Structured output via `output_config.format` built from a zod schema, validated with zod here.
 * - `stop_reason` is checked before reading content: "refusal" -> RefusalError (never retried),
 *   "max_tokens" -> one automatic retry with a doubled budget, then TruncatedOutputError.
 * - Usage (incl. cache reads/writes and whether a fallback model served) goes to a UsageSink.
 */

export type ClaudeClient = Anthropic;

export function createClaude(env: { ANTHROPIC_API_KEY: string } = readEnv(['ANTHROPIC_API_KEY'])): ClaudeClient {
  // SDK retries 408/409/429/5xx and connection errors twice itself; Trigger.dev retries the whole attempt after that.
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 15 * 60 * 1000 });
}

/* ------------------------------------------------------------------ caching */

export type CacheTtl = '5m' | '1h';

/** `cache_control` marker for a content block. Max 4 per request; longer TTLs must come first. */
export function cacheControl(ttl: CacheTtl = '5m'): BetaCacheControlEphemeral {
  return ttl === '1h' ? { type: 'ephemeral', ttl: '1h' } : { type: 'ephemeral' };
}

/** Return a copy of the block with a cache breakpoint on it. */
export function withCacheBreakpoint<T extends { cache_control?: BetaCacheControlEphemeral | null }>(block: T, ttl: CacheTtl = '5m'): T {
  return { ...block, cache_control: cacheControl(ttl) };
}

/** System prompt as a cacheable text block (system prompts are frozen strings: never interpolate per-request data). */
export function systemBlocks(text: string, ttl?: CacheTtl): BetaTextBlockParam[] {
  return [ttl ? { type: 'text', text, cache_control: cacheControl(ttl) } : { type: 'text', text }];
}

/* ------------------------------------------------------------------ usage */

export interface UsageRecord {
  route: AiRoute;
  model: string;
  stopReason: string | null;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** True when a server-side fallback model produced (part of) the answer. */
  fallbackUsed: boolean;
  /** Rough list-price estimate in USD; null for a model without a price entry. */
  costUsd: number | null;
  meta?: Record<string, string | number | boolean | null>;
}

export type UsageSink = (record: UsageRecord) => void;

/** Default sink: one JSON log line (Trigger.dev captures console output per run). */
export const consoleUsageSink: UsageSink = (record) => {
  console.info(JSON.stringify({ event: 'claude_usage', ...record }));
};

export function usageRecord(route: AiRoute, message: Pick<BetaMessage, 'model' | 'stop_reason' | 'usage'>, meta?: UsageRecord['meta']): UsageRecord {
  const u: BetaUsage = message.usage;
  const write5m = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
  const write1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const cacheWrite = u.cache_creation_input_tokens ?? write5m + write1h;
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const price = PRICING_PER_MTOK[message.model];
  const costUsd = price
    ? (u.input_tokens * price.input +
        u.output_tokens * price.output +
        cacheRead * price.cacheRead +
        (write1h ? write1h * price.cacheWrite1h + (cacheWrite - write1h) * price.cacheWrite5m : cacheWrite * price.cacheWrite5m)) /
      1_000_000
    : null;
  return {
    route,
    model: message.model,
    stopReason: message.stop_reason,
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    fallbackUsed: (u.iterations ?? []).some((it) => it.type === 'fallback_message'),
    costUsd: costUsd === null ? null : Math.round(costUsd * 1e6) / 1e6,
    meta,
  };
}

/** Sum of several usage records (e.g. one job that made two calls) for `jobs.output.usage`. */
export function sumUsage(records: UsageRecord[]): { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; costUsd: number } {
  return records.reduce(
    (acc, r) => ({
      inputTokens: acc.inputTokens + r.inputTokens,
      outputTokens: acc.outputTokens + r.outputTokens,
      cacheReadTokens: acc.cacheReadTokens + r.cacheReadTokens,
      cacheWriteTokens: acc.cacheWriteTokens + r.cacheWriteTokens,
      costUsd: Math.round((acc.costUsd + (r.costUsd ?? 0)) * 1e6) / 1e6,
    }),
    { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 },
  );
}

/* ------------------------------------------------------------------ request params */

export interface BuildParamsInput {
  route: AiRoute;
  system: string | BetaTextBlockParam[];
  messages: BetaMessageParam[];
  /** Override the route's max_tokens (e.g. per study-set kind). Not part of the cache key. */
  maxTokens?: number;
  format?: BetaJSONOutputFormat;
  /** Top-level automatic caching (moves the breakpoint to the last cacheable block). Used by the tutor. */
  autoCache?: CacheTtl;
}

/**
 * The request body every route uses: model + effort from AI_ROUTES, adaptive thinking, the
 * server-side refusal fallback. Keep `thinking` and `effort` fixed per route: changing either
 * invalidates the messages cache.
 */
export function buildParams(input: BuildParamsInput): MessageCreateParamsBase {
  const route = AI_ROUTES[input.route];
  const params: MessageCreateParamsBase = {
    model: route.model,
    max_tokens: input.maxTokens ?? route.maxTokens,
    thinking: { type: 'adaptive' },
    output_config: input.format ? { effort: route.effort, format: input.format } : { effort: route.effort },
    system: input.system,
    messages: input.messages,
    betas: [FALLBACK_BETA],
    fallbacks: FALLBACKS,
  };
  if (input.autoCache) params.cache_control = cacheControl(input.autoCache);
  return params;
}

const formatCache = new WeakMap<z.ZodType, BetaJSONOutputFormat>();

/**
 * JSON-schema output format for a zod schema (transformed for the API by the SDK helper: unsupported
 * constraints such as min/max move into descriptions; zod still enforces them on parse).
 * Memoised per schema object so the bytes are identical on every request (the format is part of the
 * prompt-cache key: a different format invalidates the cache).
 */
export function outputFormatFor(schema: z.ZodType): BetaJSONOutputFormat {
  let format = formatCache.get(schema);
  if (!format) {
    const helper = betaZodOutputFormat(schema);
    // Plain object without the helper's `parse`: we validate ourselves after checking stop_reason.
    format = { type: 'json_schema', schema: helper.schema };
    formatCache.set(schema, format);
  }
  return format;
}

/* ------------------------------------------------------------------ calls */

export interface CallOptions {
  client: ClaudeClient;
  signal?: AbortSignal;
  onUsage?: UsageSink;
  meta?: UsageRecord['meta'];
  /** Called with the number of output characters streamed so far (cheap progress signal). */
  onOutputChars?: (chars: number) => void;
}

export interface StructuredResult<T> {
  data: T;
  message: BetaMessage;
  usage: UsageRecord[];
}

/**
 * One structured call. Streams, checks stop_reason, validates with zod.
 * Throws RefusalError (permanent), TruncatedOutputError (permanent) or a transient JobError on invalid JSON.
 */
export async function callStructured<S extends z.ZodType>(
  input: Omit<BuildParamsInput, 'format'> & { schema: S; format?: BetaJSONOutputFormat },
  options: CallOptions,
): Promise<StructuredResult<z.infer<S>>> {
  const route = AI_ROUTES[input.route];
  const format = input.format ?? outputFormatFor(input.schema);
  let maxTokens = input.maxTokens ?? route.maxTokens;
  const usage: UsageRecord[] = [];

  for (let attempt = 1; ; attempt++) {
    const message = await streamToFinal(buildParams({ ...input, format, maxTokens }), options);
    const record = usageRecord(input.route, message, options.meta);
    usage.push(record);
    (options.onUsage ?? consoleUsageSink)(record);

    assertNotRefused(message, input.route);
    if (message.stop_reason === 'max_tokens') {
      if (attempt === 1 && maxTokens < route.maxTokensCeiling) {
        maxTokens = Math.min(route.maxTokensCeiling, maxTokens * 2);
        continue;
      }
      throw new TruncatedOutputError(input.route, maxTokens);
    }

    const text = textOf(message);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (err) {
      throw transient('generation_failed', `${input.route}: output was not valid JSON`, err);
    }
    const parsed = input.schema.safeParse(json);
    if (!parsed.success) {
      throw transient('generation_failed', `${input.route}: output failed validation: ${parsed.error.message.slice(0, 500)}`);
    }
    return { data: parsed.data as z.infer<S>, message, usage };
  }
}

/** Stream a request and return the final message (thinking + text blocks). */
export async function streamToFinal(params: MessageCreateParamsBase, options: CallOptions): Promise<BetaMessage> {
  const stream = options.client.beta.messages.stream(params, { signal: options.signal });
  if (options.onOutputChars) {
    const report = options.onOutputChars;
    stream.on('text', (_delta, snapshot) => report(snapshot.length));
  }
  return (await stream.finalMessage()) as BetaMessage;
}

/** Throw RefusalError when Claude (and its server-side fallback) declined. Check before reading content. */
export function assertNotRefused(message: Pick<BetaMessage, 'stop_reason' | 'stop_details'>, route: AiRoute): void {
  if (message.stop_reason === 'refusal') {
    throw new RefusalError(message.stop_details?.category ?? null, route);
  }
}

/** Concatenated text of all `text` blocks, in order (thinking and fallback marker blocks are skipped). */
export function textOf(message: Pick<BetaMessage, 'content'>): string {
  let out = '';
  for (const block of message.content) if (block.type === 'text') out += block.text;
  return out;
}
