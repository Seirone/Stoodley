import { CHUNKING, estimateTokens, type ChunkDraft, type TranscriptSegment } from '../lib/contracts';
import type { PageText } from './extract/types';

/**
 * Chunking (docs/ai-pipeline.md 5.1 step 3): no overlap, never across a page / slide / photo boundary,
 * target 1,600 chars, hard max 2,400 (split at paragraph, then sentence, then word boundaries).
 * Transcript windows close at 1,600 chars or 120 s. At most 2,000 chunks per material.
 */

const normalize = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Split on sentence ends; the terminator stays with its sentence. */
function sentences(text: string): string[] {
  const parts = text.match(/[^.!?。！？\n]+(?:[.!?。！？]+["')\]]*|\n|$)\s*/g);
  return (parts ?? [text]).map((s) => s.trim()).filter(Boolean);
}

/** Last resort: cut at whitespace near the limit (or exactly at the limit for unbroken text). */
function hardSplit(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf(' ', max);
    if (cut < max * 0.5) cut = rest.lastIndexOf('\n', max);
    if (cut < max * 0.5) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Break one oversized paragraph into pieces of at most `maxChars`, preferring sentence boundaries. */
function splitLong(paragraph: string, targetChars: number, maxChars: number): string[] {
  const pieces: string[] = [];
  let current = '';
  const flush = () => {
    if (current) pieces.push(current);
    current = '';
  };
  for (const sentence of sentences(paragraph)) {
    const parts = sentence.length > maxChars ? hardSplit(sentence, maxChars) : [sentence];
    for (const part of parts) {
      if (current && current.length + 1 + part.length > targetChars) flush();
      current = current ? `${current} ${part}` : part;
    }
  }
  flush();
  return pieces;
}

/** Pack text units into chunk strings: close a chunk before it would pass the target. */
function packUnits(units: string[], targetChars: number, maxChars: number): string[] {
  const chunks: string[] = [];
  let current = '';
  const flush = () => {
    if (current) chunks.push(current);
    current = '';
  };
  for (const unit of units) {
    if (current && current.length + 2 + unit.length > targetChars) flush();
    if (unit.length > maxChars) {
      flush();
      chunks.push(...splitLong(unit, targetChars, maxChars));
      continue;
    }
    current = current ? `${current}\n\n${unit}` : unit;
  }
  flush();
  return chunks;
}

/** Text of one page / slide / photo (or a whole document) -> chunk strings. */
export function splitText(text: string, opts: { targetChars?: number; maxChars?: number } = {}): string[] {
  const targetChars = opts.targetChars ?? CHUNKING.targetChars;
  const maxChars = opts.maxChars ?? CHUNKING.maxChars;
  const cleaned = normalize(text);
  if (!cleaned) return [];
  const paragraphs = cleaned.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return packUnits(paragraphs, targetChars, maxChars);
}

function capChunks(chunks: ChunkDraft[]): ChunkDraft[] {
  if (chunks.length <= CHUNKING.maxChunksPerMaterial) return chunks;
  console.warn(`chunking: ${chunks.length} chunks, keeping the first ${CHUNKING.maxChunksPerMaterial}`);
  return chunks.slice(0, CHUNKING.maxChunksPerMaterial);
}

const draft = (index: number, content: string, extra: Pick<ChunkDraft, 'page' | 'startSeconds' | 'endSeconds'>): ChunkDraft => ({
  chunkIndex: index,
  content,
  tokenCount: estimateTokens(content),
  ...extra,
});

/** Page-located text (PDF, slides, photos, documents, typed notes) -> chunks. Whitespace-only pages are skipped. */
export function chunkPages(pages: PageText[]): ChunkDraft[] {
  const chunks: ChunkDraft[] = [];
  for (const page of pages) {
    for (const content of splitText(page.text)) {
      chunks.push(draft(chunks.length, content, { page: page.page, startSeconds: null, endSeconds: null }));
      if (chunks.length > CHUNKING.maxChunksPerMaterial) return capChunks(chunks);
    }
  }
  return capChunks(chunks);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A segment longer than the max is cut at sentence boundaries; the time span is shared in proportion to length. */
function splitSegment(seg: TranscriptSegment): TranscriptSegment[] {
  const text = seg.text.trim();
  if (text.length <= CHUNKING.maxChars) return text ? [{ start: seg.start, end: Math.max(seg.start, seg.end), text }] : [];
  const pieces = splitLong(text, CHUNKING.targetChars, CHUNKING.maxChars);
  const total = pieces.reduce((n, p) => n + p.length, 0);
  const span = Math.max(0, seg.end - seg.start);
  let at = seg.start;
  return pieces.map((piece) => {
    const end = at + (span * piece.length) / total;
    const out = { start: at, end, text: piece };
    at = end;
    return out;
  });
}

/**
 * Transcript segments -> windows that close at 1,600 chars or 120 s of speech, whichever comes first.
 * `start_seconds` / `end_seconds` are the first segment's start and the last segment's end.
 */
export function chunkTranscript(segments: TranscriptSegment[]): ChunkDraft[] {
  const sorted = segments.flatMap(splitSegment).sort((a, b) => a.start - b.start);
  const chunks: ChunkDraft[] = [];
  let parts: string[] = [];
  let length = 0;
  let start = 0;
  let end = 0;

  const flush = () => {
    if (parts.length === 0) return;
    chunks.push(draft(chunks.length, parts.join(' '), { page: null, startSeconds: round2(start), endSeconds: round2(Math.max(start, end)) }));
    parts = [];
    length = 0;
  };

  for (const seg of sorted) {
    if (parts.length > 0 && (length + 1 + seg.text.length > CHUNKING.maxChars || seg.end - start > CHUNKING.maxSeconds)) flush();
    if (parts.length === 0) start = seg.start;
    parts.push(seg.text);
    length += (length > 0 ? 1 : 0) + seg.text.length;
    end = Math.max(end, seg.end);
    if (length >= CHUNKING.targetChars || end - start >= CHUNKING.maxSeconds) flush();
    if (chunks.length > CHUNKING.maxChunksPerMaterial) break;
  }
  flush();
  return capChunks(chunks);
}
