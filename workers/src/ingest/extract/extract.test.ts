import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { claudeJson, claudeRefusal, createTestDeps, seedCourse } from '../../lib/testing';
import { JobError } from '../../lib/errors';
import { makeDocx, makePdf, makePng, makePptx } from '../test-fixtures';
import { extractDocx } from './docx';
import { extractImages, isHeic, normalizePhoto } from './images';
import { extractPdf } from './pdf';
import { extractPptx } from './pptx';
import { extractText } from './text';
import type { ExtractContext } from './types';
import { PDFDocument } from 'pdf-lib';
import { MAX_VISION_PAGES_PER_MATERIAL, PDF_BASE64_MAX_BYTES, PDF_VISION_PAGES_PER_REQUEST, transcribePdfPages } from './vision';

function ctx() {
  const deps = createTestDeps();
  const context: ExtractContext = { deps, usage: [] };
  return { deps, context };
}

/** A valid 1-page PDF padded past the base64 limit with an unreferenced stream. */
const bigPdf = () => makePdf([{ image: true }], PDF_BASE64_MAX_BYTES + 1);

async function sentPageCount(block: unknown): Promise<number> {
  const source = (block as { source: { data: string } }).source;
  return (await PDFDocument.load(Buffer.from(source.data, 'base64'))).getPageCount();
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(JobError);
    expect((e as JobError).retryable).toBe(false);
    return (e as JobError).code;
  }
  throw new Error('expected a JobError');
};

describe('extractPdf', () => {
  it('reads the text layer page by page', async () => {
    const { context, deps } = ctx();
    const pdf = makePdf([
      'Glycolysis splits one glucose into two pyruvate in the cytoplasm.',
      'The Krebs cycle runs in the mitochondrial matrix and releases CO2.',
    ]);
    const out = await extractPdf(pdf, context);
    expect(out.pageCount).toBe(2);
    expect(out.pages.map((p) => p.page)).toEqual([1, 2]);
    expect(out.pages[0]!.text).toContain('Glycolysis splits one glucose');
    expect(out.pages[1]!.text).toContain('Krebs cycle');
    expect(deps.fakes.claude.requests).toHaveLength(0); // no vision call when every page has text
  });

  it('sends scanned pages (no text layer) to Claude vision and keeps the page numbers', async () => {
    const { context, deps } = ctx();
    deps.fakes.claude.reply(claudeJson({ pages: [{ page: 1, text: 'Handwritten: ATP synthase pumps H+ across the membrane.' }] }));
    const pdf = makePdf(['Typed page one with plenty of readable characters in it.', { image: true }, 'Typed page three also has a good amount of text.']);
    const out = await extractPdf(pdf, context);
    expect(out.pages.map((p) => p.page)).toEqual([1, 2, 3]);
    expect(out.pages[1]!.text).toContain('ATP synthase');

    const req = deps.fakes.claude.requests[0]!;
    expect(req.model).toBe('claude-opus-5-5');
    expect(req.output_config).toMatchObject({ effort: 'low' });
    const content = (req.messages[0]!.content as { type: string; text?: string; source?: { type: string; media_type?: string } }[]);
    expect(content[0]).toMatchObject({ type: 'document', source: { type: 'base64', media_type: 'application/pdf' } });
    // Only the scanned page is sent: a one-page sub-PDF numbered 1, mapped back to page 2.
    expect(content[1]!.text).toContain('pages 1 ');
    expect(await sentPageCount(content[0])).toBe(1);
    expect(context.usage).toHaveLength(1);
  });

  it('does not send blank pages or short text pages to vision (F1)', async () => {
    const { context, deps } = ctx();
    const body = Array.from({ length: 200 }, (_, i) => `Chapter text page ${i + 1} with plenty of readable characters.`);
    body[10] = null as unknown as string; // blank page: no text, no image
    body[50] = 'Title'; // short text page
    const out = await extractPdf(makePdf(body), context);
    expect(deps.fakes.claude.requests).toHaveLength(0);
    expect(out.pageCount).toBe(200);
    expect(out.pages.some((p) => p.page === 51 && p.text.includes('Title'))).toBe(true);
  });

  it('keeps the text layer when vision is refused for a partly scanned PDF (F2)', async () => {
    const { context, deps } = ctx();
    deps.fakes.claude.reply(claudeRefusal());
    const out = await extractPdf(makePdf(['Typed page with plenty of readable characters in it.', { image: true }]), context);
    expect(out.pages.map((p) => p.page)).toEqual([1]);
  });

  it('keeps the text layer when vision output is truncated (F2)', async () => {
    const { context, deps } = ctx();
    deps.fakes.claude.reply({ ...claudeJson({ pages: [] }), stop_reason: 'max_tokens' });
    deps.fakes.claude.reply({ ...claudeJson({ pages: [] }), stop_reason: 'max_tokens' });
    const out = await extractPdf(makePdf(['Typed page with plenty of readable characters in it.', { image: true }]), context);
    expect(out.pages.map((p) => p.page)).toEqual([1]);
  });

  it('skips a scanned page Claude cannot read and keeps going', async () => {
    const { context, deps } = ctx();
    deps.fakes.claude.reply(claudeJson({ pages: [{ page: 1, text: '' }] }));
    const out = await extractPdf(makePdf([{ image: true }, 'This page has an ordinary text layer with enough characters.']), context);
    expect(out.pages.map((p) => p.page)).toEqual([2]);
    expect(out.pageCount).toBe(2);
  });

  it('propagates a Claude refusal for the scanned pages (permanent content_refused)', async () => {
    const { context, deps } = ctx();
    deps.fakes.claude.reply(claudeRefusal());
    expect(await code(extractPdf(makePdf([{ image: true }]), context))).toBe('content_refused');
  });

  it('uses the Files API above the base64 limit and deletes the file afterwards', async () => {
    const { context, deps } = ctx();
    deps.fakes.claude.reply(claudeJson({ pages: [{ page: 1, text: 'Big scan text.' }] }));
    const out = await transcribePdfPages(context, bigPdf(), [1]);
    expect(out.get(1)).toBe('Big scan text.');
    const content = deps.fakes.claude.requests[0]!.messages[0]!.content as { type: string; source?: { type: string; file_id?: string } }[];
    expect(content[0]!.source).toEqual({ type: 'file', file_id: 'file_fake_1' });
    expect(deps.fakes.claude.uploadedFiles).toEqual([{ id: 'file_fake_1', deleted: true }]);
  });

  it('deletes the uploaded file even when the call fails', async () => {
    const { context, deps } = ctx();
    deps.fakes.claude.reply(claudeRefusal());
    await expect(transcribePdfPages(context, bigPdf(), [1])).rejects.toBeInstanceOf(JobError);
    expect(deps.fakes.claude.uploadedFiles[0]).toMatchObject({ deleted: true });
  });

  it('asks for at most 20 pages per request and caps the pages per material (F2)', async () => {
    const { context, deps } = ctx();
    deps.fakes.claude.replyAlways(claudeJson({ pages: [] }));
    const n = MAX_VISION_PAGES_PER_MATERIAL + 50;
    const pdf = makePdf(Array.from({ length: n }, () => ({ image: true as const })));
    await transcribePdfPages(context, pdf, Array.from({ length: n }, (_, i) => i + 1));
    expect(deps.fakes.claude.requests).toHaveLength(Math.ceil(MAX_VISION_PAGES_PER_MATERIAL / PDF_VISION_PAGES_PER_REQUEST));
    for (const r of deps.fakes.claude.requests) {
      const doc = (r.messages[0]!.content as unknown[])[0];
      expect(await sentPageCount(doc)).toBeLessThanOrEqual(PDF_VISION_PAGES_PER_REQUEST);
    }
  });

  it('maps a corrupt file to a permanent unsupported_file / extraction_failed error', async () => {
    const { context } = ctx();
    const c = await code(extractPdf(Buffer.from('this is not a pdf at all'), context));
    expect(['unsupported_file', 'extraction_failed']).toContain(c);
  });
});

describe('extractPptx', () => {
  it('orders slides by presentation.xml (not by file name), joins runs, appends notes, skips empty slides', async () => {
    const pptx = await makePptx([
      { fileNumber: 2, paragraphs: [['Cellular ', 'respiration'], ['Overview of ', 'ATP', ' production']], notes: ['Mention the exam.', 'Second note line.'] },
      { fileNumber: 1, paragraphs: [['Glycolysis']] },
      { fileNumber: 3, paragraphs: [] },
      { fileNumber: 4, paragraphs: [['Krebs & friends <cycle>']] },
    ]);
    const out = await extractPptx(pptx);
    expect(out.pageCount).toBe(4);
    expect(out.pages.map((p) => p.page)).toEqual([1, 2, 4]);
    expect(out.pages[0]!.text).toBe('Cellular respiration\nOverview of ATP production\nNotes: Mention the exam.\nSecond note line.');
    expect(out.pages[1]!.text).toBe('Glycolysis');
    expect(out.pages[2]!.text).toBe('Krebs & friends <cycle>');
    for (const p of out.pages) expect(p.text).not.toContain('9'); // slide-number field skipped
  });

  it('rejects something that is not a pptx', async () => {
    expect(await code(extractPptx(Buffer.from('plain text')))).toBe('unsupported_file');
    expect(await code(extractPptx(await makeDocx(['a docx is a zip but not a presentation'])))).toBe('unsupported_file');
  });
});

describe('extractDocx', () => {
  it('extracts paragraphs separated by blank lines', async () => {
    const out = await extractDocx(await makeDocx(['First paragraph about glycolysis.', 'Second paragraph about the Krebs cycle.']));
    expect(out.pageCount).toBeNull();
    expect(out.pages).toHaveLength(1);
    expect(out.pages[0]!.page).toBeNull();
    expect(out.pages[0]!.text).toBe('First paragraph about glycolysis.\n\nSecond paragraph about the Krebs cycle.');
  });

  it('returns no pages for an empty document and rejects garbage', async () => {
    expect((await extractDocx(await makeDocx(['   ']))).pages).toEqual([]);
    expect(await code(extractDocx(Buffer.from('not a zip')))).toBe('unsupported_file');
  });
});

describe('extractText', () => {
  it('returns the typed text, or nothing when blank', () => {
    expect(extractText('My notes').pages).toEqual([{ page: null, text: 'My notes' }]);
    expect(extractText('  \n ').pages).toEqual([]);
    expect(extractText(null).pages).toEqual([]);
  });
});

describe('photos', () => {
  it('resizes to <= 2000 px as JPEG', async () => {
    const big = await makePng(4000, 3000);
    const jpeg = await normalizePhoto(big);
    const meta = await sharp(jpeg).metadata();
    expect(meta.format).toBe('jpeg');
    expect(Math.max(meta.width!, meta.height!)).toBe(2000);
    // small images are not enlarged
    const small = await sharp(await normalizePhoto(await makePng(64, 48))).metadata();
    expect([small.width, small.height]).toEqual([64, 48]);
  });

  it('detects HEIC and reports a decode failure as unsupported_file', async () => {
    const fakeHeic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(40)]);
    expect(isHeic(fakeHeic)).toBe(true);
    expect(isHeic(await makePng())).toBe(false);
    expect(await code(normalizePhoto(fakeHeic))).toBe('unsupported_file');
    expect(await code(normalizePhoto(Buffer.from('garbage bytes, not an image')))).toBe('unsupported_file');
  });

  it('transcribes photos in batches of 10 and maps text to photo numbers', async () => {
    const { context, deps } = ctx();
    const s = seedCourse(deps.fakes.db);
    const materialId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const folder = `${s.userId}/${materialId}`;
    const png = await makePng();
    deps.fakes.db.storage.put('materials', `${folder}/original`, png, 'image/png');
    for (let n = 2; n <= 12; n++) deps.fakes.db.storage.put('materials', `${folder}/page-${n}`, png, 'image/png');
    deps.fakes.claude.reply(
      claudeJson({ pages: Array.from({ length: 10 }, (_, i) => ({ page: i + 1, text: `Photo ${i + 1} text` })) }),
      claudeJson({ pages: [{ page: 11, text: 'Photo 11 text' }, { page: 12, text: '' }] }),
    );
    const out = await extractImages(deps.db, { userId: s.userId, materialId, storagePath: `${folder}/original` }, context);
    expect(out.pageCount).toBe(12);
    expect(out.pages.map((p) => p.page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(deps.fakes.claude.requests).toHaveLength(2);
    const first = deps.fakes.claude.requests[0]!.messages[0]!.content as { type: string; source?: { media_type: string } }[];
    expect(first.filter((b) => b.type === 'image')).toHaveLength(10);
    expect(first.filter((b) => b.type === 'image').every((b) => b.source?.media_type === 'image/jpeg')).toBe(true);
    const second = deps.fakes.claude.requests[1]!.messages[0]!.content as { type: string }[];
    expect(second.filter((b) => b.type === 'image')).toHaveLength(2);
  });

  it('a missing storage object is a permanent not_found', async () => {
    const { context, deps } = ctx();
    const s = seedCourse(deps.fakes.db);
    expect(await code(extractImages(deps.db, { userId: s.userId, materialId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', storagePath: `${s.userId}/x/original` }, context))).toBe('not_found');
  });
});
