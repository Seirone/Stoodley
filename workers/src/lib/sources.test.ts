import { describe, expect, it } from 'vitest';
import { budgetSources, formatSourceLabel, formatTimestamp, loadSourceMaterials, renderMaterial, renderSourceBlocks, resolveSourceRef, type SourceMaterial } from './sources';
import { createTestDeps, seedCourse } from './testing';

async function load() {
  const deps = createTestDeps();
  const s = seedCourse(deps.fakes.db);
  const materials = await loadSourceMaterials(deps.db, { userId: s.userId, materialIds: [s.pdfId, s.recordingId] });
  return { s, materials };
}

describe('loadSourceMaterials / renderMaterial', () => {
  it('renders page markers for documents and timestamps + bookmarks for recordings', async () => {
    const { materials } = await load();
    const pdf = renderMaterial(materials[0]!);
    expect(pdf).toContain('<material ref="M1" kind="pdf" title="Lecture 12 – Cellular Respiration">');
    expect(pdf).toContain('[p. 2]\nThe Krebs cycle');
    const rec = renderMaterial(materials[1]!);
    expect(rec).toContain('[0:00] Today we review');
    expect(rec).toContain('[bookmark 31:44] This will be on the exam');
    // bookmark comes before the chunk that starts after it
    expect(rec.indexOf('[bookmark 31:44]')).toBeLessThan(rec.indexOf('[48:20]'));
  });

  it('ignores materials of another learner', async () => {
    const deps = createTestDeps();
    const s = seedCourse(deps.fakes.db);
    const other = await loadSourceMaterials(deps.db, { userId: '00000000-0000-4000-8000-000000000000', materialIds: [s.pdfId] });
    expect(other).toEqual([]);
  });

  it('puts exactly one cache breakpoint, on the last material', async () => {
    const { materials } = await load();
    const blocks = renderSourceBlocks(materials, '1h');
    expect(blocks.map((b) => b.cache_control ?? null)).toEqual([null, { type: 'ephemeral', ttl: '1h' }]);
  });
});

describe('budgetSources', () => {
  const big = (n: number): SourceMaterial => ({
    id: 'm',
    ref: 'M1',
    title: 'Big',
    kind: 'pdf',
    pageCount: n,
    durationSeconds: null,
    bookmarks: [],
    omittedChunks: 0,
    chunks: Array.from({ length: n }, (_, i) => ({ chunkId: i, index: i, content: 'x'.repeat(1000), page: i + 1, startSeconds: null, endSeconds: null })),
  });

  it('keeps everything under the budget and samples evenly + deterministically above it', () => {
    expect(budgetSources([big(10)], 20_000)[0]!.omittedChunks).toBe(0);
    const a = budgetSources([big(100)], 25_000)[0]!;
    const b = budgetSources([big(100)], 25_000)[0]!;
    expect(a.chunks.length).toBe(25);
    expect(a.omittedChunks).toBe(75);
    expect(a.chunks.map((c) => c.index)).toEqual(b.chunks.map((c) => c.index));
    expect(a.chunks[1]!.index).toBe(4);
    expect(renderMaterial(a)).toContain('(Excerpts: 25 of 100 sections');
  });
});

describe('labels and refs', () => {
  it('formats timestamps and citation labels', () => {
    expect(formatTimestamp(1904)).toBe('31:44');
    expect(formatTimestamp(3729)).toBe('1:02:09');
    expect(formatSourceLabel('Lecture 10 slides', 'slides', 8)).toBe('Lecture 10 slides, slide 8');
    expect(formatSourceLabel('Lecture 10 PDF', 'pdf', 8)).toBe('Lecture 10 PDF, p. 8');
    expect(formatSourceLabel('Lecture 14 audio', 'audio', null, 1904)).toBe('Lecture 14 audio, 31:44');
    expect(formatSourceLabel('Lab notes', 'doc', 0)).toBe('Lab notes');
  });

  it('resolves model refs and drops impossible locators', async () => {
    const { s, materials } = await load();
    expect(resolveSourceRef(materials, { material: 'm1', page: 2, seconds: -1 })).toEqual({
      materialId: s.pdfId,
      page: 2,
      startSeconds: null,
      label: 'Lecture 12 – Cellular Respiration, p. 2',
    });
    expect(resolveSourceRef(materials, { material: 'M1', page: 99, seconds: -1 }).page).toBeNull();
    expect(resolveSourceRef(materials, { material: 'M2', page: 0, seconds: 1904 }).label).toBe('Lecture recording · Nov 30, 31:44');
    expect(resolveSourceRef(materials, { material: 'M9', page: 1, seconds: -1 }).materialId).toBeNull();
  });
});
