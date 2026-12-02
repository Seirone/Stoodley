import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildParams, callStructured, outputFormatFor, sumUsage, usageRecord } from './claude';
import { JobError, RefusalError, TruncatedOutputError, isRetryable } from './errors';
import { AI_ROUTES, FALLBACK_BETA } from './models';
import { FakeClaude, claudeJson, claudeRefusal, claudeTruncated, fakeMessage } from './testing';

const schema = z.object({ answer: z.string() });
const input = { route: 'grade' as const, system: 'sys', messages: [{ role: 'user' as const, content: 'hi' }], schema };

describe('buildParams', () => {
  it('uses the route model + explicit effort, adaptive thinking and the server-side refusal fallback', () => {
    const p = buildParams({ route: 'tutor', system: 's', messages: [] });
    expect(p.model).toBe('claude-opus-5-5');
    expect(p.thinking).toEqual({ type: 'adaptive' });
    expect(p.output_config).toEqual({ effort: AI_ROUTES.tutor.effort });
    expect(p.betas).toEqual([FALLBACK_BETA]);
    expect(p.fallbacks).toBe('default');
    expect(p).not.toHaveProperty('temperature');
  });

  it('adds top-level automatic caching only when asked', () => {
    expect(buildParams({ route: 'tutor', system: 's', messages: [] }).cache_control).toBeUndefined();
    expect(buildParams({ route: 'tutor', system: 's', messages: [], autoCache: '5m' }).cache_control).toEqual({ type: 'ephemeral' });
  });
});

describe('outputFormatFor', () => {
  it('is memoised per schema (byte-identical format = stable cache key)', () => {
    expect(outputFormatFor(schema)).toBe(outputFormatFor(schema));
    expect(outputFormatFor(schema).type).toBe('json_schema');
    expect(outputFormatFor(schema)).not.toHaveProperty('parse');
  });
});

describe('callStructured', () => {
  it('streams, validates and returns typed data plus usage', async () => {
    const claude = new FakeClaude().reply(claudeJson({ answer: '42' }, { usage: { cache_read_input_tokens: 5000 } }));
    const seen: unknown[] = [];
    const res = await callStructured(input, { client: claude.asClient(), onUsage: (r) => seen.push(r) });
    expect(res.data).toEqual({ answer: '42' });
    expect(res.usage[0]?.cacheReadTokens).toBe(5000);
    expect(seen).toHaveLength(1);
    const req = claude.requests[0]!;
    expect(req.output_config?.format?.type).toBe('json_schema');
    expect(req.output_config?.effort).toBe(AI_ROUTES.grade.effort);
    expect(req.max_tokens).toBe(AI_ROUTES.grade.maxTokens);
  });

  it('throws a permanent RefusalError on stop_reason "refusal"', async () => {
    const claude = new FakeClaude().reply(claudeRefusal('bio'));
    const err = await callStructured(input, { client: claude.asClient(), onUsage: () => {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RefusalError);
    expect((err as RefusalError).category).toBe('bio');
    expect((err as JobError).code).toBe('content_refused');
    expect(isRetryable(err)).toBe(false);
  });

  it('retries once with a doubled max_tokens, then gives up permanently', async () => {
    const claude = new FakeClaude().reply(claudeTruncated(), claudeJson({ answer: 'ok' }));
    const res = await callStructured(input, { client: claude.asClient(), onUsage: () => {} });
    expect(res.data.answer).toBe('ok');
    expect(claude.requests.map((r) => r.max_tokens)).toEqual([8000, 16000]);

    const twice = new FakeClaude().reply(claudeTruncated(), claudeTruncated());
    const err = await callStructured(input, { client: twice.asClient(), onUsage: () => {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TruncatedOutputError);
    expect(isRetryable(err)).toBe(false);
  });

  it('treats invalid JSON or a schema mismatch as transient (Trigger.dev retries)', async () => {
    const bad = new FakeClaude().reply(fakeMessage([{ type: 'text', text: 'not json', citations: null } as never]));
    const e1 = await callStructured(input, { client: bad.asClient(), onUsage: () => {} }).catch((e: unknown) => e);
    expect(e1).toBeInstanceOf(JobError);
    expect(isRetryable(e1)).toBe(true);

    const wrong = new FakeClaude().reply(claudeJson({ nope: 1 }));
    const e2 = await callStructured(input, { client: wrong.asClient(), onUsage: () => {} }).catch((e: unknown) => e);
    expect(isRetryable(e2)).toBe(true);
  });
});

describe('usageRecord', () => {
  it('prices Opus 5.5 usage including cache reads/writes and flags fallbacks', () => {
    const msg = fakeMessage([], {
      fallback: true,
      usage: {
        input_tokens: 1_000_000,
        output_tokens: 100_000,
        cache_read_input_tokens: 1_000_000,
        cache_creation_input_tokens: 0,
      },
    });
    const r = usageRecord('generate', msg);
    expect(r.costUsd).toBeCloseTo(4 + 2 + 0.2, 6);
    expect(r.fallbackUsed).toBe(true);
    expect(sumUsage([r, r]).costUsd).toBeCloseTo(12.4, 6);
  });
});
