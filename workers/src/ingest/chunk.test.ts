import { describe, expect, it } from 'vitest';
import { CHUNKING, estimateTokens } from '../lib/contracts';
import { chunkPages, chunkTranscript, splitText } from './chunk';

const words = (s: string) => s.split(/\s+/).filter(Boolean);
const sentence = (n: number) => `Sentence number ${n} explains one small idea about cellular respiration.`;
const longText = (sentences: number) => Array.from({ length: sentences }, (_, i) => sentence(i)).join(' ');

describe('chunkPages', () => {
  it('keeps short pages whole, one chunk per page, with consecutive indexes and token counts', () => {
    const chunks = chunkPages([
      { page: 1, text: 'Glycolysis splits glucose.' },
      { page: 2, text: 'The Krebs cycle runs in the matrix.' },
    ]);
    expect(chunks.map((c) => [c.chunkIndex, c.page, c.content])).toEqual([
      [0, 1, 'Glycolysis splits glucose.'],
      [1, 2, 'The Krebs cycle runs in the matrix.'],
    ]);
    expect(chunks[0]).toMatchObject({ startSeconds: null, endSeconds: null, tokenCount: estimateTokens('Glycolysis splits glucose.') });
  });

  it('never crosses a page boundary and never overlaps: every word appears exactly once, in order', () => {
    const pages = [
      { page: 1, text: longText(60) },
      { page: 2, text: longText(10) },
      { page: 3, text: longText(45) },
    ];
    const chunks = chunkPages(pages);
    for (const p of pages) {
      const joined = chunks.filter((c) => c.page === p.page).map((c) => c.content).join(' ');
      expect(words(joined)).toEqual(words(p.text));
    }
    expect(chunks.map((c) => c.page)).toEqual([...chunks.map((c) => c.page)].sort((a, b) => (a ?? 0) - (b ?? 0)));
    expect(chunks.map((c) => c.chunkIndex)).toEqual(chunks.map((_, i) => i));
  });

  it('respects the target (1600) and the hard maximum (2400)', () => {
    const chunks = chunkPages([{ page: 1, text: longText(200) }]);
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) {
      expect(c.content.length).toBeLessThanOrEqual(CHUNKING.maxChars);
      expect(c.content.length).toBeLessThanOrEqual(CHUNKING.targetChars);
    }
    // sentence boundaries: every chunk ends at a sentence end
    for (const c of chunks) expect(c.content.endsWith('.')).toBe(true);
  });

  it('packs paragraphs up to the target and splits at paragraph boundaries first', () => {
    const para = (n: number) => `${sentence(n)} ${sentence(n + 1)} ${sentence(n + 2)} ${sentence(n + 3)}`; // ~280 chars
    const text = Array.from({ length: 20 }, (_, i) => para(i * 4)).join('\n\n');
    const chunks = splitText(text);
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(CHUNKING.targetChars);
      // a chunk is made of whole paragraphs
      for (const piece of c.split('\n\n')) expect(piece.startsWith('Sentence number')).toBe(true);
    }
    expect(words(chunks.join(' '))).toEqual(words(text));
  });

  it('keeps a paragraph between target and max in one piece, and splits one above max', () => {
    const mid = longText(30).slice(0, 2000); // between 1600 and 2400
    expect(splitText(mid)).toHaveLength(1);
    const big = longText(80); // ~5,500 chars, no paragraph breaks
    const parts = splitText(big);
    expect(parts.length).toBeGreaterThan(2);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(CHUNKING.maxChars);
    expect(words(parts.join(' '))).toEqual(words(big));
  });

  it('hard-splits text without any boundary at the maximum', () => {
    const blob = 'x'.repeat(6000);
    const parts = splitText(blob);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(CHUNKING.maxChars);
    expect(parts.join('')).toBe(blob);
  });

  it('skips whitespace-only pages and keeps null pages (documents)', () => {
    const chunks = chunkPages([
      { page: 1, text: '  \n\n \t ' },
      { page: 2, text: 'Real content.' },
      { page: null, text: 'Document text.' },
    ]);
    expect(chunks.map((c) => c.page)).toEqual([2, null]);
  });

  it('keeps only the first 2000 chunks', () => {
    const pages = Array.from({ length: 2300 }, (_, i) => ({ page: i + 1, text: `Page ${i + 1} text.` }));
    const chunks = chunkPages(pages);
    expect(chunks).toHaveLength(CHUNKING.maxChunksPerMaterial);
    expect(chunks.at(-1)?.chunkIndex).toBe(1999);
  });
});

describe('chunkTranscript', () => {
  const seg = (start: number, end: number, text: string) => ({ start, end, text });

  it('closes a window at 1600 characters', () => {
    const text = 'a'.repeat(390); // 4 segments ~ 1560 + separators -> closes on the 5th
    const segments = Array.from({ length: 10 }, (_, i) => seg(i * 10, i * 10 + 9, text));
    const chunks = chunkTranscript(segments);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(CHUNKING.maxChars);
    expect(chunks[0]!.content.length).toBeGreaterThanOrEqual(CHUNKING.targetChars);
    expect(chunks[0]).toMatchObject({ page: null, startSeconds: 0 });
  });

  it('closes a window at 120 seconds even when the text is short', () => {
    const segments = Array.from({ length: 30 }, (_, i) => seg(i * 20, i * 20 + 18, `Short sentence ${i}.`)); // 600 s
    const chunks = chunkTranscript(segments);
    expect(chunks.length).toBeGreaterThanOrEqual(5);
    for (const c of chunks) expect(c.endSeconds! - c.startSeconds!).toBeLessThanOrEqual(CHUNKING.maxSeconds);
  });

  it('is contiguous, ordered and loses no text', () => {
    const segments = Array.from({ length: 50 }, (_, i) => seg(i * 17, i * 17 + 15, `Segment ${i} says something useful about the Krebs cycle.`));
    const chunks = chunkTranscript(segments);
    expect(words(chunks.map((c) => c.content).join(' '))).toEqual(words(segments.map((s) => s.text).join(' ')));
    for (let i = 1; i < chunks.length; i++) {
      expect(chunks[i]!.startSeconds!).toBeGreaterThanOrEqual(chunks[i - 1]!.endSeconds!);
      expect(chunks[i]!.chunkIndex).toBe(i);
    }
    expect(chunks.at(-1)!.endSeconds).toBe(50 * 17 - 17 + 15);
  });

  it('splits a single huge segment and shares its time span', () => {
    const chunks = chunkTranscript([seg(10, 110, longText(120))]);
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(CHUNKING.maxChars);
    expect(chunks[0]!.startSeconds).toBe(10);
    expect(chunks.at(-1)!.endSeconds).toBeCloseTo(110, 1);
  });

  it('drops empty segments and rounds times to two decimals', () => {
    const chunks = chunkTranscript([seg(0, 1.23456, 'Hello there.'), seg(1.23456, 2, '   ')]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ startSeconds: 0, endSeconds: 1.23 });
    expect(chunkTranscript([])).toEqual([]);
  });
});
