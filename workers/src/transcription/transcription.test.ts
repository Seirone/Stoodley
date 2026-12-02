import { describe, expect, it } from 'vitest';
import { FakeDeepgram, FakeSupabase, deepgramResponse } from '../lib/testing';
import { JobError, statusOf } from '../lib/errors';
import { MAX_MEDIA_SECONDS, assertRecordingDuration, transcribeMaterial } from './index';

const input = { userId: 'u1', materialId: 'm1', kind: 'audio' as const, storagePath: 'u1/m1/original', mimeType: 'audio/mpeg' };

function setup() {
  const db = new FakeSupabase();
  db.storage.put('materials', input.storagePath, 'x');
  const dg = new FakeDeepgram();
  return { db, dg, deps: { db: db.asClient(), deepgram: dg.asClient(), probeDuration: async () => null } };
}

async function failure(p: Promise<unknown>): Promise<JobError> {
  try {
    await p;
  } catch (e) {
    return e as JobError;
  }
  throw new Error('expected rejection');
}

describe('transcribeMaterial cost guards (F8)', () => {
  it('asks Deepgram once per attempt: SDK retries are off for the prerecorded request', async () => {
    const { dg, deps } = setup();
    await transcribeMaterial(deps, input);
    expect(dg.transcribeOptions[0]).toMatchObject({ maxRetries: 0 });
  });

  it('rejects media longer than the cap with file_too_large before calling Deepgram', async () => {
    const { dg, deps } = setup();
    const err = await failure(transcribeMaterial({ ...deps, probeDuration: async () => MAX_MEDIA_SECONDS + 1 }, input));
    expect([err.code, err.retryable]).toEqual(['file_too_large', false]);
    expect(dg.transcribeCalls).toHaveLength(0);
  });

  it('accepts media at the cap and when the duration is unknown', async () => {
    const a = setup();
    await transcribeMaterial({ ...a.deps, probeDuration: async () => MAX_MEDIA_SECONDS }, input);
    expect(a.dg.transcribeCalls).toHaveLength(1);
  });
});

describe('transcribeMaterial', () => {
  it('sends the nova-3 request with a signed URL and maps the response', async () => {
    const { dg, deps } = setup();
    dg.response = deepgramResponse(
      [
        { start: 0, end: 12.345, text: ' Hello there. ' },
        { start: 12.345, end: 20, text: 'Second part.' },
      ],
      20,
      'req-9',
    );
    const out = await transcribeMaterial(deps, input);
    expect(dg.transcribeCalls).toHaveLength(1);
    expect(dg.transcribeCalls[0]).toMatchObject({
      model: 'nova-3',
      smart_format: true,
      punctuate: true,
      paragraphs: true,
      utterances: true,
      detect_language: true,
    });
    expect(String(dg.transcribeCalls[0]!.url)).toContain('expires=3600');
    expect(out).toEqual({
      segments: [
        { start: 0, end: 12.35, text: 'Hello there.' },
        { start: 12.35, end: 20, text: 'Second part.' },
      ],
      durationSeconds: 20,
      language: 'en',
      requestId: 'req-9',
    });
  });

  it('merges short utterances up to 30 s', async () => {
    const { dg, deps } = setup();
    const segs = Array.from({ length: 20 }, (_, i) => ({ start: i * 3, end: i * 3 + 3, text: `s${i}` }));
    dg.response = deepgramResponse(segs, 60);
    const out = await transcribeMaterial(deps, input);
    for (const s of out.segments) expect(s.end - s.start).toBeLessThanOrEqual(30);
    expect(out.segments.length).toBeLessThan(20);
    expect(out.segments.slice(0, -1).every((s) => s.end - s.start >= 5)).toBe(true);
    expect(out.segments.map((s) => s.text).join(' ')).toBe(segs.map((s) => s.text).join(' '));
  });

  it('falls back to paragraph sentences when there are no utterances', async () => {
    const { dg, deps } = setup();
    const r = deepgramResponse([
      { start: 0, end: 6, text: 'One.' },
      { start: 6, end: 14, text: 'Two.' },
    ]) as { results: { utterances?: unknown[] } };
    r.results.utterances = [];
    dg.response = r;
    const out = await transcribeMaterial(deps, input);
    expect(out.segments.map((s) => s.text)).toEqual(['One.', 'Two.']);
  });

  it('throws empty_transcript when there are no words', async () => {
    const { dg, deps } = setup();
    dg.response = deepgramResponse([{ start: 0, end: 5, text: '   ' }]);
    const err = await failure(transcribeMaterial(deps, input));
    expect(err.code).toBe('empty_transcript');
    expect(err.retryable).toBe(false);
  });

  it('classifies Deepgram errors', async () => {
    const { dg, deps } = setup();
    const cases: [number | undefined, string, boolean][] = [
      [400, 'unsupported_file', false],
      [401, 'transcription_failed', false],
      [403, 'transcription_failed', false],
      [429, 'transcription_failed', true],
      [503, 'transcription_failed', true],
      [undefined, 'transcription_failed', true],
    ];
    for (const [status, code, retryable] of cases) {
      dg.response = Object.assign(new Error('boom https://secret.example/sign?token=abc'), status ? { statusCode: status } : {});
      if (status) expect(statusOf(dg.response)).toBe(status);
      const err = await failure(transcribeMaterial(deps, input));
      expect(err.code).toBe(code);
      expect(err.retryable).toBe(retryable);
      expect(err.message).not.toContain('secret.example');
    }
  });
});

describe('assertRecordingDuration', () => {
  it('ignores other kinds', () => {
    expect(() => assertRecordingDuration('audio', 10, 9999)).not.toThrow();
  });
  it('allows max(60 s, 10%) over the claim', () => {
    expect(() => assertRecordingDuration('recording', 1000, 1100)).not.toThrow();
    expect(() => assertRecordingDuration('recording', 1000, 1101)).toThrow(/reported/);
    expect(() => assertRecordingDuration('recording', 100, 160)).not.toThrow();
    expect(() => assertRecordingDuration('recording', 100, 161)).toThrow();
  });
  it('treats null as 0 and throws a permanent quota_exceeded', () => {
    expect(() => assertRecordingDuration('recording', null, 60)).not.toThrow();
    try {
      assertRecordingDuration('recording', null, 61);
      throw new Error('no throw');
    } catch (e) {
      expect((e as JobError).code).toBe('quota_exceeded');
      expect((e as JobError).retryable).toBe(false);
    }
  });
});
