import type { TranscriptSegment } from '../lib/contracts';

/** Pure mapping from a Deepgram prerecorded response to Stoodley transcript segments. */

export const MIN_SEGMENT_SECONDS = 5;
export const MAX_SEGMENT_SECONDS = 30;

interface Timed {
  start?: number;
  end?: number;
  transcript?: string;
  text?: string;
}

export interface DeepgramResults {
  utterances?: Timed[];
  channels?: {
    detected_language?: string;
    alternatives?: { transcript?: string; paragraphs?: { paragraphs?: { sentences?: Timed[] }[] } }[];
  }[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function toSegment(t: Timed, text: string | undefined): TranscriptSegment | null {
  const trimmed = (text ?? '').trim();
  if (!trimmed || typeof t.start !== 'number' || typeof t.end !== 'number') return null;
  return { start: round2(t.start), end: round2(t.end), text: trimmed };
}

/** Raw (unmerged) segments: utterances first, then paragraph sentences. Empty text dropped. */
export function rawSegments(results: DeepgramResults): TranscriptSegment[] {
  const utt = (results.utterances ?? []).map((u) => toSegment(u, u.transcript)).filter((s): s is TranscriptSegment => s !== null);
  if (utt.length > 0) return utt;
  const paragraphs = results.channels?.[0]?.alternatives?.[0]?.paragraphs?.paragraphs ?? [];
  return paragraphs
    .flatMap((p) => p.sentences ?? [])
    .map((s) => toSegment(s, s.text))
    .filter((s): s is TranscriptSegment => s !== null);
}

/** Merge neighbours so segments are about 5-30 s: short ones absorb the next while the result stays <= 30 s. */
export function mergeSegments(segments: TranscriptSegment[]): TranscriptSegment[] {
  const out: TranscriptSegment[] = [];
  let cur: TranscriptSegment | null = null;
  for (const seg of segments) {
    if (!cur) {
      cur = { ...seg };
      continue;
    }
    const canMerge = seg.end - cur.start <= MAX_SEGMENT_SECONDS;
    if (cur.end - cur.start < MIN_SEGMENT_SECONDS && canMerge) {
      cur = { start: cur.start, end: Math.max(cur.end, seg.end), text: `${cur.text} ${seg.text}` };
    } else {
      out.push(cur);
      cur = { ...seg };
    }
  }
  if (cur) {
    const prev = out.at(-1);
    if (prev && cur.end - cur.start < MIN_SEGMENT_SECONDS && cur.end - prev.start <= MAX_SEGMENT_SECONDS) {
      out[out.length - 1] = { start: prev.start, end: Math.max(prev.end, cur.end), text: `${prev.text} ${cur.text}` };
    } else {
      out.push(cur);
    }
  }
  return out.map((s) => ({ start: round2(s.start), end: round2(s.end), text: s.text }));
}

export function mapResults(results: DeepgramResults): TranscriptSegment[] {
  return mergeSegments(rawSegments(results));
}

export function detectedLanguage(results: DeepgramResults): string | null {
  return results.channels?.[0]?.detected_language ?? null;
}
