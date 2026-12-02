import { createHash } from 'node:crypto';
import type { VoyageAIClient } from 'voyageai';
import type { DeepgramLike } from '../providers';
import type { ElevenLabsLike } from '../elevenlabs';
import type { EmbeddingClient } from '../embeddings';
import type { TranscriptSegment } from '../contracts';

/**
 * Fakes for Voyage, Deepgram and ElevenLabs. Same method paths as the real SDKs; responses are
 * deterministic. The real SDK methods return an HttpResponsePromise (awaitable, plus
 * `.withRawResponse()`), so the fakes return promises with that method too.
 */

function httpResponse<T>(data: T, headers: Record<string, string> = {}): Promise<T> & { withRawResponse(): Promise<{ data: T; rawResponse: { headers: Headers; status: number } }> } {
  const p = Promise.resolve(data) as Promise<T> & { withRawResponse(): Promise<{ data: T; rawResponse: { headers: Headers; status: number } }> };
  p.withRawResponse = async () => ({ data, rawResponse: { headers: new Headers(headers), status: 200 } });
  return p;
}

/* ------------------------------------------------------------------ Voyage */

/** Deterministic unit vector for a text (same text -> same vector), any dimension. */
export function fakeVector(text: string, dimensions = 1024): number[] {
  const out: number[] = [];
  let seed = createHash('sha256').update(text).digest();
  while (out.length < dimensions) {
    for (let i = 0; i + 1 < seed.length && out.length < dimensions; i += 2) out.push(((seed.readUInt16BE(i) / 65535) * 2 - 1));
    seed = createHash('sha256').update(seed).digest();
  }
  const norm = Math.sqrt(out.reduce((n, v) => n + v * v, 0)) || 1;
  return out.map((v) => v / norm);
}

export class FakeVoyage {
  readonly calls: { input: string[]; inputType?: string; model: string; outputDimension?: number }[] = [];
  /** Set to make the next call fail (e.g. a 429-shaped error). */
  failNext?: Error;

  readonly embed = (req: Parameters<VoyageAIClient['embed']>[0]) => {
    const input = Array.isArray(req.input) ? (req.input as string[]) : [req.input as string];
    this.calls.push({ input, inputType: req.inputType, model: req.model, outputDimension: req.outputDimension });
    if (this.failNext) {
      const err = this.failNext;
      this.failNext = undefined;
      return Promise.reject(err) as ReturnType<VoyageAIClient['embed']>;
    }
    const dims = req.outputDimension ?? 1024;
    return httpResponse({
      object: 'list',
      data: input.map((text, index) => ({ object: 'embedding', embedding: fakeVector(text, dims), index })),
      model: req.model,
      usage: { totalTokens: input.reduce((n, t) => n + Math.ceil(t.length / 4), 0) },
    }) as unknown as ReturnType<VoyageAIClient['embed']>;
  };

  asClient(): EmbeddingClient {
    return this as unknown as EmbeddingClient;
  }
}

/* ------------------------------------------------------------------ Deepgram */

/** A Deepgram prerecorded response (ListenV1Response shape) built from segments. */
export function deepgramResponse(segments: TranscriptSegment[], durationSeconds?: number, requestId = 'dg-req-1') {
  const transcript = segments.map((s) => s.text).join(' ');
  const duration = durationSeconds ?? segments.at(-1)?.end ?? 0;
  const words = segments.flatMap((s) => {
    const parts = s.text.split(/\s+/).filter(Boolean);
    const step = parts.length ? (s.end - s.start) / parts.length : 0;
    return parts.map((w, i) => ({ word: w.toLowerCase(), punctuated_word: w, start: s.start + i * step, end: s.start + (i + 1) * step, confidence: 0.98 }));
  });
  return {
    metadata: { request_id: requestId, created: '2026-12-01T12:00:00Z', duration, channels: 1, models: ['nova-3'], model_info: {}, transaction_key: 'deprecated' },
    results: {
      channels: [
        {
          alternatives: [
            {
              transcript,
              confidence: 0.97,
              words,
              paragraphs: {
                transcript,
                paragraphs: segments.map((s) => ({ sentences: [{ text: s.text, start: s.start, end: s.end }], start: s.start, end: s.end, num_words: s.text.split(/\s+/).length })),
              },
            },
          ],
          detected_language: 'en',
        },
      ],
      utterances: segments.map((s, i) => ({ start: s.start, end: s.end, confidence: 0.97, channel: 0, transcript: s.text, words: [], speaker: 0, id: `u${i}` })),
    },
  };
}

export class FakeDeepgram {
  readonly transcribeCalls: Record<string, unknown>[] = [];
  /** Per-request options (second argument) of each transcribeUrl call. */
  readonly transcribeOptions: (Record<string, unknown> | undefined)[] = [];
  readonly grantCalls: { ttl_seconds?: number }[] = [];
  /** What transcribeUrl returns (default: two short segments). Set an Error to make it fail. */
  response: unknown | Error = deepgramResponse([
    { start: 0, end: 4.2, text: 'Welcome back to Biology 101.' },
    { start: 4.2, end: 9.8, text: 'Today we cover the Krebs cycle.' },
  ]);

  readonly listen = {
    v1: {
      media: {
        transcribeUrl: (req: Record<string, unknown>, options?: Record<string, unknown>) => {
          this.transcribeCalls.push(req);
          this.transcribeOptions.push(options);
          if (this.response instanceof Error) return Promise.reject(this.response);
          return httpResponse(this.response, { 'dg-request-id': 'dg-req-1' });
        },
      },
    },
  };

  readonly auth = {
    v1: {
      tokens: {
        grant: (req?: { ttl_seconds?: number }) => {
          this.grantCalls.push(req ?? {});
          return httpResponse({ access_token: 'fake-deepgram-jwt', expires_in: req?.ttl_seconds ?? 30 });
        },
      },
    },
  };

  asClient(): DeepgramLike {
    return this as unknown as DeepgramLike;
  }
}

/* ------------------------------------------------------------------ ElevenLabs */

/** Bytes of a tiny fake "MP3" (not playable; tests only check concatenation and upload). */
export const FAKE_MP3_FRAME = Buffer.from([0xff, 0xfb, 0x90, 0x64, 0x00, 0x00, 0x00, 0x00]);

export class FakeElevenLabs {
  readonly calls: { inputs: { text: string; voiceId: string }[]; modelId?: string; outputFormat?: string; previousRequestIds?: string[] }[] = [];
  /** Seconds of audio per character (default ~15 chars/s). */
  secondsPerChar = 1 / 15;
  failNext?: Error;

  readonly textToDialogue = {
    convertWithTimestamps: (req: { inputs: { text: string; voiceId: string }[]; modelId?: string; outputFormat?: string; previousRequestIds?: string[] }) => {
      this.calls.push(structuredClone(req));
      if (this.failNext) {
        const err = this.failNext;
        this.failNext = undefined;
        return Promise.reject(err);
      }
      let t = 0;
      let charIndex = 0;
      const voiceSegments = req.inputs.map((input, dialogueInputIndex) => {
        const start = t;
        t += input.text.length * this.secondsPerChar;
        const seg = {
          voiceId: input.voiceId,
          startTimeSeconds: Math.round(start * 1000) / 1000,
          endTimeSeconds: Math.round(t * 1000) / 1000,
          characterStartIndex: charIndex,
          characterEndIndex: charIndex + input.text.length,
          dialogueInputIndex,
        };
        charIndex += input.text.length;
        return seg;
      });
      const audio = Buffer.concat(req.inputs.map(() => FAKE_MP3_FRAME));
      return httpResponse({ audioBase64: audio.toString('base64'), voiceSegments }, { 'request-id': `el-req-${this.calls.length}` });
    },
    convert: () => Promise.reject(new Error('FakeElevenLabs: use convertWithTimestamps')),
  };

  asClient(): ElevenLabsLike {
    return this as unknown as ElevenLabsLike;
  }
}
