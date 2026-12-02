import { beforeEach, describe, expect, it, vi } from 'vitest';
import { claimJob } from '../lib/jobs';
import { JobError, permanent } from '../lib/errors';
import type { ChunkDraft } from '../lib/contracts';
import { LINK_ERROR_MESSAGES } from '@stoodley/core';
import { FakeYouTube, claudeJson, claudeRefusal, createTestDeps, fakeRunContext, seedCourse, seedJob, type TestDeps } from '../lib/testing';
import { runJob } from '../lib/trigger/run-job';
import { PROMPT_VERSION } from '../prompts';

vi.mock('../transcription', async (importOriginal) => ({
  transcribeMaterial: vi.fn(),
  // the real YouTube path (it only talks to deps.youtube, a FakeYouTube in these tests)
  transcribeYouTube: vi.fn((await importOriginal<typeof import('../transcription')>()).transcribeYouTube),
  // same rule as the real one (docs/ai-pipeline.md 5.2): measured > claimed + max(60, 10%) -> quota_exceeded
  assertRecordingDuration: vi.fn((kind: string, claimed: number | null, measured: number) => {
    if (kind !== 'recording' || claimed === null) return;
    if (measured > claimed + Math.max(60, 0.1 * claimed)) throw permanent('quota_exceeded', 'recording longer than charged');
  }),
}));

import { assertRecordingDuration, transcribeMaterial } from '../transcription';
import { INSERT_BATCH_SIZE, embeddingText, indexMaterialChunks } from './index-material';
import { mimeTypeFor, processMaterialJob } from './process-material';
import { makeDocx, makePdf, makePptx } from './test-fixtures';

type Kind = 'pdf' | 'slides' | 'doc' | 'audio' | 'video' | 'image' | 'text' | 'recording';

const topicsReply = (...names: string[]) => claudeJson({ topics: names.map((name) => ({ name })) });

function setup(kind: Kind, extra: Record<string, unknown> = {}, file?: { data: Buffer | string; mime?: string }) {
  const deps = createTestDeps();
  const db = deps.fakes.db;
  const s = seedCourse(db);
  const [m] = db.seed('materials', {
    user_id: s.userId,
    course_id: s.courseId,
    kind,
    status: 'uploaded',
    title: 'Lecture 12 slides',
    progress: 0,
    storage_path: kind === 'text' ? null : undefined,
    ...extra,
  });
  const materialId = String(m!.id);
  if (kind !== 'text' && extra.storage_path === undefined) {
    const path = `${s.userId}/${materialId}/original`;
    db.rows('materials').find((r) => r.id === materialId)!.storage_path = path;
    if (file) db.storage.put('materials', path, file.data, file.mime);
  }
  const jobId = seedJob(db, { userId: s.userId, kind: 'process_material', input: { material_id: materialId }, materialId, courseId: s.courseId });
  const material = () => db.rows('materials').find((r) => r.id === materialId)!;
  const job = () => db.rows('jobs').find((r) => r.id === jobId)!;
  const chunks = () => db.rows('material_chunks').filter((r) => r.material_id === materialId).sort((a, b) => Number(a.chunk_index) - Number(b.chunk_index));
  const run = async (d: TestDeps = deps) => {
    const claim = await claimJob(d.db, jobId, 'process_material', { runId: 'run_1' });
    if (claim.status !== 'claimed') throw new Error(`not claimed: ${claim.reason}`);
    return processMaterialJob({ ...d, deepgram: d.fakes.deepgram as never }, claim.job);
  };
  return { deps, db, s, materialId, jobId, material, job, chunks, run };
}

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(JobError);
    expect((e as JobError).retryable).toBe(false);
    return (e as JobError).code;
  }
  throw new Error('expected a JobError');
};

const pageText = (n: number) => `Page ${n}: glycolysis splits glucose into pyruvate and the Krebs cycle oxidises it in the mitochondrial matrix.`;

beforeEach(() => {
  vi.mocked(transcribeMaterial).mockReset();
  vi.mocked(assertRecordingDuration).mockClear();
});

describe('processMaterialJob: PDF', () => {
  it('extracts, chunks, embeds, writes chunks + topics and marks the material ready', async () => {
    const t = setup('pdf', { size_bytes: 1234 }, { data: makePdf([pageText(1), pageText(2), pageText(3)]), mime: 'application/pdf' });
    t.deps.fakes.claude.reply(topicsReply('Glycolysis', 'Krebs cycle'));

    const output = (await t.run()) as Record<string, unknown>;

    const rows = t.chunks();
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => [r.chunk_index, r.page])).toEqual([[0, 1], [1, 2], [2, 3]]);
    expect(rows[0]).toMatchObject({ user_id: t.s.userId, course_id: t.s.courseId, material_id: t.materialId, start_seconds: null, end_seconds: null });
    expect(String(rows[0]!.content)).toContain('Page 1: glycolysis');
    expect(String(rows[0]!.embedding)).toMatch(/^\[.+\]$/);
    expect(String(rows[0]!.embedding).split(',')).toHaveLength(1024);
    expect(rows[0]!.token_count).toBe(Math.ceil(String(rows[0]!.content).length / 4));

    // embedded text carries the title + locator header; stored content does not
    const embedded = t.deps.fakes.voyage.calls.flatMap((c) => c.input);
    expect(embedded[0]).toMatch(/^Lecture 12 slides \(p\. 1\)\nPage 1: glycolysis/);
    expect(String(rows[0]!.content)).not.toContain('Lecture 12 slides');
    expect(t.deps.fakes.voyage.calls[0]).toMatchObject({ inputType: 'document', model: 'voyage-4', outputDimension: 1024 });

    expect(t.material()).toMatchObject({ status: 'ready', progress: 100, error: null, page_count: 3 });
    expect(t.material().processed_at).toBeTruthy();
    expect(t.db.rows('topics').map((r) => r.name)).toEqual(expect.arrayContaining(['Glycolysis', 'Krebs cycle']));

    expect(output).toMatchObject({ chunk_count: 3, page_count: 3, duration_seconds: null, topics: ['Glycolysis', 'Krebs cycle'], prompt_version: PROMPT_VERSION });
    expect(output.usage).toMatchObject({ inputTokens: 1200, outputTokens: 800 });

    // topics call: ingestTopics route, rendered material first, existing topics listed
    const topicsReq = t.deps.fakes.claude.requests[0]!;
    expect(topicsReq.output_config).toMatchObject({ effort: 'low' });
    const text = JSON.stringify(topicsReq.messages);
    expect(text).toContain('<material ref=\\"M1\\" kind=\\"pdf\\"');
    expect(text).toContain('Existing course topics');
  });

  it('a re-run replaces the chunks (idempotent) and does not duplicate topics', async () => {
    const t = setup('pdf', {}, { data: makePdf([pageText(1), pageText(2)]) });
    t.deps.fakes.claude.reply(topicsReply('Glycolysis'), topicsReply('Glycolysis'));
    await t.run();
    const firstIds = t.chunks().map((r) => r.id);
    const topicCount = t.db.rows('topics').length;
    // retry: the job is claimed again by the same run
    await t.run();
    expect(t.chunks()).toHaveLength(2);
    expect(t.chunks().map((r) => r.chunk_index)).toEqual([0, 1]);
    expect(t.chunks().map((r) => r.id)).not.toEqual(firstIds);
    expect(t.db.rows('topics')).toHaveLength(topicCount);
    expect(t.material().status).toBe('ready');
  });

  it('mirrors monotonic progress and stages to the material', async () => {
    const t = setup('pdf', {}, { data: makePdf([pageText(1)]) });
    t.deps.fakes.claude.reply(topicsReply('Glycolysis'));
    await t.run();
    const progress = t.db.writes
      .filter((w) => w.table === 'materials' && w.op === 'update')
      .map((w) => Number(w.rows[0]!.progress));
    expect(progress.slice(0, 3)).toEqual([0, 5, 10]); // claim (processing), reading, extracting
    for (let i = 1; i < progress.length; i++) expect(progress[i]!).toBeGreaterThanOrEqual(progress[i - 1]!);
    const stages = t.db.writes.filter((w) => w.table === 'jobs').map((w) => w.rows[0]!.stage);
    expect(stages).toEqual(expect.arrayContaining(['Reading your file', 'Extracting text', 'Indexing', 'Finding topics']));
    expect(t.job().progress).toBeGreaterThanOrEqual(95);
    expect(t.job().progress).toBeLessThanOrEqual(99);
  });

  it('topic extraction failures (refusal, bad JSON, API errors) never fail the job', async () => {
    for (const reply of [claudeRefusal('cyber'), new Error('boom'), claudeJson({ nope: true })]) {
      const t = setup('pdf', {}, { data: makePdf([pageText(1)]) });
      t.deps.fakes.claude.reply(reply);
      const output = (await t.run()) as Record<string, unknown>;
      expect(output.topics).toEqual([]);
      expect(t.material().status).toBe('ready');
      expect(t.chunks()).toHaveLength(1);
    }
  });

  it('scanned pages go through vision and are indexed with their page numbers', async () => {
    const t = setup('pdf', {}, { data: makePdf([pageText(1), { image: true }]) });
    t.deps.fakes.claude.reply(claudeJson({ pages: [{ page: 1, text: 'Scanned page two: the electron transport chain.' }] }), topicsReply('Electron transport'));
    const output = (await t.run()) as { usage: { inputTokens: number } };
    expect(t.chunks().map((r) => r.page)).toEqual([1, 2]);
    expect(output.usage.inputTokens).toBe(2400); // vision call + topics call
  });

  it('a retry after an embedding failure reuses the vision output instead of calling Claude again (F5)', async () => {
    const t = setup('pdf', {}, { data: makePdf([pageText(1), { image: true }]) });
    t.deps.fakes.claude.reply(claudeJson({ pages: [{ page: 1, text: 'Scanned page two: the electron transport chain.' }] }));
    t.deps.fakes.voyage.failNext = new Error('voyage 429');
    await expect(t.run()).rejects.toThrow('voyage 429');
    expect(t.deps.fakes.claude.requests).toHaveLength(1);

    t.deps.fakes.claude.reply(topicsReply('Electron transport'));
    await t.run();
    expect(t.deps.fakes.claude.requests).toHaveLength(2); // only the topics call was added
    expect(t.chunks().map((r) => r.page)).toEqual([1, 2]);
    expect(t.material().status).toBe('ready');
  });

  it('a corrupt PDF fails permanently and leaves the material unprocessed', async () => {
    const t = setup('pdf', {}, { data: 'definitely not a pdf' });
    expect(['unsupported_file', 'extraction_failed']).toContain(await codeOf(t.run()));
    expect(t.chunks()).toHaveLength(0);
    expect(t.material().status).not.toBe('ready');
  });

  it('a PDF with no text anywhere is empty_material', async () => {
    const t = setup('pdf', {}, { data: makePdf([{ image: true }, { image: true }]) });
    t.deps.fakes.claude.reply(claudeJson({ pages: [{ page: 1, text: '' }, { page: 2, text: '' }] }));
    expect(await codeOf(t.run())).toBe('empty_material');
  });
});

describe('processMaterialJob: other document kinds', () => {
  it('slides: page_count is the slide count, notes are indexed', async () => {
    const pptx = await makePptx([
      { fileNumber: 1, paragraphs: [['Intro slide']], notes: ['Say hello'] },
      { fileNumber: 2, paragraphs: [] },
      { fileNumber: 3, paragraphs: [['Last slide']] },
    ]);
    const t = setup('slides', {}, { data: pptx });
    t.deps.fakes.claude.reply(topicsReply('Intro'));
    await t.run();
    expect(t.material()).toMatchObject({ status: 'ready', page_count: 3 });
    expect(t.chunks().map((r) => [r.page, r.content])).toEqual([[1, 'Intro slide\nNotes: Say hello'], [3, 'Last slide']]);
    expect(t.deps.fakes.voyage.calls[0]!.input[1]).toBe('Lecture 12 slides (slide 3)\nLast slide');
  });

  it('docx: no page numbers, split into chunks, page_count untouched', async () => {
    const paragraphs = Array.from({ length: 40 }, (_, i) => `Paragraph ${i}: ${'cell biology '.repeat(15)}`);
    const t = setup('doc', { page_count: null }, { data: await makeDocx(paragraphs) });
    t.deps.fakes.claude.reply(topicsReply('Cell biology'));
    const output = (await t.run()) as { chunk_count: number; page_count: number | null };
    expect(output.chunk_count).toBeGreaterThan(2);
    expect(output.page_count).toBeNull();
    expect(t.chunks().every((r) => r.page === null)).toBe(true);
    expect(t.material().page_count ?? null).toBeNull();
    // no locator: the embedded text is "<title>\n<content>"
    expect(t.deps.fakes.voyage.calls[0]!.input[0]).toMatch(/^Lecture 12 slides\nParagraph 0/);
  });

  it('typed text has no storage object and is read from text_content', async () => {
    const t = setup('text', { text_content: 'My own study notes about enzymes.', title: 'Notes' });
    t.deps.fakes.claude.reply(topicsReply('Enzymes'));
    await t.run();
    expect(t.chunks().map((r) => r.content)).toEqual(['My own study notes about enzymes.']);
    expect(t.material().status).toBe('ready');
  });

  it('whitespace-only typed text is empty_material', async () => {
    const t = setup('text', { text_content: '  \n\n ' });
    expect(await codeOf(t.run())).toBe('empty_material');
  });

  it('documents over 150 MB are file_too_large without downloading anything', async () => {
    const t = setup('pdf', { size_bytes: 151 * 1024 * 1024 });
    expect(await codeOf(t.run())).toBe('file_too_large');
    expect(t.deps.fakes.voyage.calls).toHaveLength(0);
  });

  it('a missing storage object is a permanent not_found', async () => {
    const t = setup('pdf'); // row has a storage_path, the object does not exist
    expect(await codeOf(t.run())).toBe('not_found');
  });

  it('a material deleted before the run starts is not_found', async () => {
    const t = setup('pdf', {}, { data: makePdf([pageText(1)]) });
    t.db.tables.materials = [];
    expect(await codeOf(t.run())).toBe('not_found');
  });

  it('a material deleted mid-run (FK violation on insert) is not_found', async () => {
    const t = setup('pdf', {}, { data: makePdf([pageText(1)]) });
    const from = t.db.from.bind(t.db);
    (t.deps.fakes.db as { from: unknown }).from = (name: string) => {
      const qb = from(name) as unknown as { insert: (rows: unknown) => unknown };
      if (name === 'material_chunks') {
        qb.insert = () => ({ then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { code: '23503', message: 'fk violation' } }).then(ok) });
      }
      return qb;
    };
    expect(await codeOf(t.run())).toBe('not_found');
  });

  it('a material deleted after indexing (nothing left to mark ready) is not_found', async () => {
    const t = setup('pdf', {}, { data: makePdf([pageText(1)]) });
    const embed = t.deps.fakes.voyage.embed;
    (t.deps.fakes.voyage as { embed: unknown }).embed = (req: Parameters<typeof embed>[0]) => {
      t.db.tables.materials = [];
      return embed(req);
    };
    expect(await codeOf(t.run())).toBe('not_found');
  });

  it('infers a mime type from the kind when mime_type is null', () => {
    expect(mimeTypeFor('pdf', null)).toBe('application/pdf');
    expect(mimeTypeFor('audio', null)).toBe('audio/mpeg');
    expect(mimeTypeFor('video', 'video/quicktime')).toBe('video/quicktime');
  });
});

describe('processMaterialJob: media', () => {
  const segments = [
    { start: 0, end: 30, text: 'Welcome to biology.' },
    { start: 30, end: 62, text: 'Today we cover the Krebs cycle in detail.' },
    { start: 200, end: 230, text: 'Remember that oxygen is the final electron acceptor.' },
  ];

  it('transcribes, stores transcript + measured duration, chunks with timestamps, then marks ready', async () => {
    vi.mocked(transcribeMaterial).mockResolvedValue({ segments, durationSeconds: 230.4, language: 'en', requestId: 'r1' });
    const t = setup('audio', { mime_type: null, duration_seconds: null, title: 'Lecture 14' });
    t.deps.fakes.claude.reply(topicsReply('Krebs cycle'));

    const output = (await t.run()) as Record<string, unknown>;

    const call = vi.mocked(transcribeMaterial).mock.calls[0]!;
    expect(call[1]).toMatchObject({ userId: t.s.userId, materialId: t.materialId, kind: 'audio', storagePath: `${t.s.userId}/${t.materialId}/original`, mimeType: 'audio/mpeg' });
    expect(call[0].deepgram).toBe(t.deps.fakes.deepgram);
    expect(t.material().transcript).toEqual(segments);
    expect(t.material()).toMatchObject({ status: 'ready', duration_seconds: 230, progress: 100 });
    expect(output).toMatchObject({ duration_seconds: 230, page_count: null });
    const rows = t.chunks();
    expect(rows).toHaveLength(2); // 120 s window closes before the segment at 200 s
    expect(rows.map((r) => [r.start_seconds, r.end_seconds, r.page])).toEqual([[0, 62, null], [200, 230, null]]);
    expect(t.deps.fakes.voyage.calls[0]!.input[1]).toMatch(/^Lecture 14 \(3:20\)\nRemember that oxygen/);
    expect(t.material().page_count ?? null).toBeNull();
  });

  it('a retry after an embedding failure reuses the saved transcript and does not call Deepgram again (F5)', async () => {
    vi.mocked(transcribeMaterial).mockResolvedValue({ segments, durationSeconds: 230.4, language: 'en', requestId: 'r1' });
    const t = setup('audio', { duration_seconds: null });
    t.deps.fakes.voyage.failNext = new Error('voyage 429');
    await expect(t.run()).rejects.toThrow('voyage 429');
    expect(t.material().transcript).toEqual(segments); // saved before indexing
    expect(transcribeMaterial).toHaveBeenCalledTimes(1);

    t.deps.fakes.claude.reply(topicsReply('Krebs cycle'));
    await t.run(); // second claim: attempts = 2
    expect(transcribeMaterial).toHaveBeenCalledTimes(1);
    expect(t.material()).toMatchObject({ status: 'ready', duration_seconds: 230 });
    expect(t.chunks()).toHaveLength(2);
  });

  it('a recording much longer than charged fails with quota_exceeded before anything is written', async () => {
    vi.mocked(transcribeMaterial).mockResolvedValue({ segments, durationSeconds: 3600, language: 'en', requestId: 'r2' });
    const t = setup('recording', { duration_seconds: 1800 });
    expect(await codeOf(t.run())).toBe('quota_exceeded');
    expect(assertRecordingDuration).toHaveBeenCalledWith('recording', 1800, 3600);
    expect(t.chunks()).toHaveLength(0);
    expect(t.material().transcript ?? null).toBeNull();
    expect(t.material().status).not.toBe('ready');
  });

  it('a recording within tolerance is processed', async () => {
    vi.mocked(transcribeMaterial).mockResolvedValue({ segments, durationSeconds: 232, language: 'en', requestId: 'r3' });
    const t = setup('recording', { duration_seconds: 230 });
    t.deps.fakes.claude.reply(topicsReply('Oxygen'));
    await t.run();
    expect(t.material()).toMatchObject({ status: 'ready', duration_seconds: 232 });
  });

  it('transcription errors propagate unchanged (permanent empty_transcript)', async () => {
    vi.mocked(transcribeMaterial).mockRejectedValue(permanent('empty_transcript', 'no speech'));
    const t = setup('video');
    expect(await codeOf(t.run())).toBe('empty_transcript');
  });
});

describe('processMaterialJob: link materials (source_url)', () => {
  const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  const MP3 = 'https://cdn.example.org/lectures/week-1.mp3';

  function setupLink(kind: 'audio' | 'video', url: string, input: { title_from_source?: boolean } = {}, title = 'Video link') {
    const t = setup(kind, { storage_path: null, source_url: url, title, mime_type: null, duration_seconds: null });
    t.db.rows('jobs').find((r) => r.id === t.jobId)!.input = { material_id: t.materialId, ...input };
    const youtube = new FakeYouTube();
    const run = () => t.run({ ...t.deps, youtube } as never);
    return { ...t, youtube, run };
  }

  it('YouTube: reads captions (no Deepgram), takes the video title when added without one, then indexes', async () => {
    const t = setupLink('video', YT, { title_from_source: true });
    t.deps.fakes.claude.reply(topicsReply('Krebs cycle'));
    const output = (await t.run()) as Record<string, unknown>;

    expect(t.youtube.calls).toEqual(['dQw4w9WgXcQ']);
    expect(transcribeMaterial).not.toHaveBeenCalled();
    expect(t.material()).toMatchObject({ status: 'ready', title: 'The Krebs cycle explained', duration_seconds: 754, progress: 100 });
    expect(t.material().transcript).toEqual([
      { start: 0, end: 7.9, text: 'Welcome back. Today: the Krebs cycle.' },
      { start: 7.9, end: 14.5, text: 'It runs in the mitochondrial matrix.' },
    ]);
    expect(t.chunks().map((r) => [r.start_seconds, r.end_seconds])).toEqual([[0, 14.5]]);
    expect(output).toMatchObject({ chunk_count: 1, duration_seconds: 754 });
    // the embedding header and topic prompt already use the real title
    expect(t.deps.fakes.voyage.calls[0]!.input[0]).toMatch(/^The Krebs cycle explained( \(0:00\))?\nWelcome back/);
  });

  it('YouTube: a learner-given title is kept', async () => {
    const t = setupLink('video', YT, { title_from_source: false }, 'Week 3 lecture');
    t.deps.fakes.claude.reply(topicsReply('Krebs cycle'));
    await t.run();
    expect(t.material()).toMatchObject({ status: 'ready', title: 'Week 3 lecture' });
  });

  it('YouTube without captions fails the job and the material with no_captions and the learner-facing message', async () => {
    const t = setupLink('video', YT, { title_from_source: true });
    const youtube = new FakeYouTube();
    youtube.video = { segments: [] };
    await expect(
      runJob({ kind: 'process_material', jobId: t.jobId, ctx: fakeRunContext(), db: t.deps.db }, (job) =>
        processMaterialJob({ ...t.deps, youtube }, job),
      ),
    ).rejects.toThrow(/no captions/);
    expect(t.job()).toMatchObject({ status: 'failed' });
    expect(String(t.job().error)).toBe(`no_captions: ${LINK_ERROR_MESSAGES.no_captions}`);
    expect(t.material()).toMatchObject({ status: 'failed', error: 'no_captions', title: 'Video link' });
    expect(t.chunks()).toHaveLength(0);
  });

  it('direct media link: Deepgram transcribes the URL itself (no storage path)', async () => {
    vi.mocked(transcribeMaterial).mockResolvedValue({
      segments: [{ start: 0, end: 20, text: 'Welcome to week one.' }],
      durationSeconds: 20.2,
      language: 'en',
      requestId: 'r9',
    });
    const t = setupLink('audio', MP3, { title_from_source: false }, 'week-1');
    t.deps.fakes.claude.reply(topicsReply('Intro'));
    await t.run();
    expect(vi.mocked(transcribeMaterial).mock.calls[0]![1]).toMatchObject({
      kind: 'audio',
      storagePath: null,
      sourceUrl: MP3,
      mimeType: 'audio/mpeg',
    });
    expect(t.youtube.calls).toHaveLength(0);
    expect(t.material()).toMatchObject({ status: 'ready', title: 'week-1', duration_seconds: 20 });
  });

  it('a stored link that is not importable fails permanently without calling any provider', async () => {
    const t = setupLink('audio', 'https://example.org/article');
    expect(await codeOf(t.run())).toBe('unsupported_file');
    expect(transcribeMaterial).not.toHaveBeenCalled();
    expect(t.youtube.calls).toHaveLength(0);
  });
});

describe('processMaterialJob: through runJob (the Trigger.dev task body)', () => {
  it('marks the job succeeded with the output, and failures fail the job and the material', async () => {
    const ok = setup('text', { text_content: 'Enzymes speed up reactions.' });
    ok.deps.fakes.claude.reply(topicsReply('Enzymes'));
    await runJob({ kind: 'process_material', jobId: ok.jobId, ctx: fakeRunContext(), db: ok.deps.db }, (job) => processMaterialJob(ok.deps, job));
    expect(ok.job()).toMatchObject({ status: 'succeeded', progress: 100 });
    expect(ok.job().output).toMatchObject({ chunk_count: 1, topics: ['Enzymes'], prompt_version: PROMPT_VERSION });
    expect(ok.material().status).toBe('ready');

    const bad = setup('text', { text_content: '   ' });
    await expect(runJob({ kind: 'process_material', jobId: bad.jobId, ctx: fakeRunContext(), db: bad.deps.db }, (job) => processMaterialJob(bad.deps, job))).rejects.toThrow(/empty_material/);
    expect(bad.job()).toMatchObject({ status: 'failed' });
    expect(String(bad.job().error)).toMatch(/^empty_material:/);
    expect(bad.material()).toMatchObject({ status: 'failed', error: 'empty_material' });
  });
});

describe('indexMaterialChunks', () => {
  it('inserts in batches of 200 and embeds with a title + locator header', async () => {
    const deps = createTestDeps();
    const s = seedCourse(deps.fakes.db);
    const [m] = deps.fakes.db.seed('materials', { user_id: s.userId, course_id: s.courseId, kind: 'pdf', status: 'processing', title: 'T', progress: 0 });
    const materialId = String(m!.id);
    const chunks: ChunkDraft[] = Array.from({ length: 450 }, (_, i) => ({ chunkIndex: i, content: `content ${i}`, page: i + 1, startSeconds: null, endSeconds: null, tokenCount: 3 }));
    await indexMaterialChunks(deps, { userId: s.userId, courseId: s.courseId, materialId, title: 'T', kind: 'pdf', chunks });
    const inserts = deps.fakes.db.writes.filter((w) => w.table === 'material_chunks' && w.op === 'insert');
    expect(inserts.map((w) => w.rows.length)).toEqual([INSERT_BATCH_SIZE, INSERT_BATCH_SIZE, 50]);
    expect(deps.fakes.db.rows('material_chunks').filter((r) => r.material_id === materialId)).toHaveLength(450);
    expect(deps.fakes.voyage.calls.flatMap((c) => c.input)[0]).toBe('T (p. 1)\ncontent 0');
  });

  it('builds embedding text per kind and omits an empty locator', () => {
    const c = (page: number | null, start: number | null): ChunkDraft => ({ chunkIndex: 0, content: 'x', page, startSeconds: start, endSeconds: null, tokenCount: 1 });
    expect(embeddingText('Deck', 'slides', c(8, null))).toBe('Deck (slide 8)\nx');
    expect(embeddingText('Scan', 'image', c(2, null))).toBe('Scan (photo 2)\nx');
    expect(embeddingText('Talk', 'audio', c(null, 1904))).toBe('Talk (31:44)\nx');
    expect(embeddingText('Notes', 'doc', c(null, null))).toBe('Notes\nx');
  });

  it('keeps the previous chunks when embedding fails', async () => {
    const deps = createTestDeps();
    const s = seedCourse(deps.fakes.db);
    deps.fakes.voyage.failNext = new Error('429');
    const before = deps.fakes.db.rows('material_chunks').length;
    await expect(
      indexMaterialChunks(deps, { userId: s.userId, courseId: s.courseId, materialId: s.pdfId, title: 'T', kind: 'pdf', chunks: [{ chunkIndex: 0, content: 'c', page: 1, startSeconds: null, endSeconds: null, tokenCount: 1 }] }),
    ).rejects.toThrow();
    expect(deps.fakes.db.rows('material_chunks')).toHaveLength(before);
  });
});

describe('trigger task', () => {
  it('is registered as process-material', async () => {
    const { processMaterial } = await import('../trigger/process-material');
    expect(processMaterial.id).toBe('process-material');
  });
});
