import Anthropic, { toFile } from '@anthropic-ai/sdk';
import { PDFDocument } from 'pdf-lib';
import type { BetaContentBlockParam } from '@anthropic-ai/sdk/resources/beta/messages';
import { callStructured, systemBlocks } from '../../lib/claude';
import { RefusalError, TruncatedOutputError } from '../../lib/errors';
import { VISION_TRANSCRIBE_SYSTEM, visionTranscribeUserText } from '../../prompts';
import { pageTranscriptionSchema } from '../../schemas';
import type { ExtractContext } from './types';

/**
 * A PDF is sent as a base64 `document` block up to this size. The request limit is 32 MB for the whole
 * body and base64 adds a third, so the raw limit is 24 MB (docs/ai-pipeline.md says "<= 32 MB" for the
 * encoded document). Larger PDFs go through the Files API and are deleted after use.
 */
export const PDF_BASE64_MAX_BYTES = 24 * 1024 * 1024;
/**
 * Pages Claude is asked to transcribe per request. A dense scanned page is ~600-900 output tokens, so 20 pages
 * (plus low-effort thinking) stay well inside the route's max_tokens.
 */
export const PDF_VISION_PAGES_PER_REQUEST = 20;
/** At most this many pages of one material go to vision; the rest are logged and skipped. */
export const MAX_VISION_PAGES_PER_MATERIAL = 300;
/** Photos per Claude call. */
export const PHOTOS_PER_REQUEST = 10;

type Transcribed = Map<number, string>;

/** pdf-lib could not load the file or copy the pages (a PDF pdf.js reads but pdf-lib does not). */
export class PdfSubsetError extends Error {
  constructor(cause: unknown) {
    super(`could not build a page subset: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = 'PdfSubsetError';
  }
}

/** Errors that mean "vision could not read these pages", not "the whole job failed". */
export function isSkippableVisionError(err: unknown): boolean {
  return err instanceof PdfSubsetError || err instanceof RefusalError || err instanceof TruncatedOutputError || err instanceof Anthropic.BadRequestError;
}

export interface TranscribePdfOptions {
  /**
   * When set, a skippable error (refusal, truncation, 400, or a page subset we cannot build) is reported here and
   * the batch is skipped instead of thrown. Transient errors (429, 5xx, timeouts) always throw so Trigger.dev retries.
   */
  onBatchError?: (err: unknown, pages: number[]) => void;
}

/** A small PDF holding only `pages` (1-based, in order): the scanned pages are billed, the rest of the file is not. */
async function subsetPdf(src: PDFDocument, pages: number[]): Promise<Buffer> {
  const dst = await PDFDocument.create();
  const copied = await dst.copyPages(src, pages.map((p) => p - 1));
  for (const page of copied) dst.addPage(page);
  return Buffer.from(await dst.save());
}

/**
 * Ask Claude to transcribe specific pages of a PDF that have no text (scans). Only those pages are sent, as a
 * sub-PDF per request of at most PDF_VISION_PAGES_PER_REQUEST pages. Returns original page number -> text
 * (pages Claude leaves out or returns blank are absent / empty).
 */
export async function transcribePdfPages(ctx: ExtractContext, pdf: Buffer, pages: number[], options: TranscribePdfOptions = {}): Promise<Transcribed> {
  const { claude, onUsage } = ctx.deps;
  const out: Transcribed = new Map();
  if (pages.length > MAX_VISION_PAGES_PER_MATERIAL) {
    console.warn(`vision: ${pages.length} scanned pages, transcribing the first ${MAX_VISION_PAGES_PER_MATERIAL} only`);
    pages = pages.slice(0, MAX_VISION_PAGES_PER_MATERIAL);
  }
  let src: PDFDocument | null = null;
  for (let i = 0; i < pages.length; i += PDF_VISION_PAGES_PER_REQUEST) {
    const batch = pages.slice(i, i + PDF_VISION_PAGES_PER_REQUEST);
    let fileId: string | null = null;
    try {
      let sub: Buffer;
      try {
        src ??= await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false });
        sub = await subsetPdf(src, batch);
      } catch (e) {
        throw new PdfSubsetError(e);
      }
      let source: BetaContentBlockParam;
      if (sub.length <= PDF_BASE64_MAX_BYTES) {
        source = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: sub.toString('base64') } };
      } else {
        const uploaded = await claude.files.upload({ file: await toFile(sub, 'document.pdf', { type: 'application/pdf' }) });
        fileId = uploaded.id;
        source = { type: 'document', source: { type: 'file', file_id: fileId } };
      }
      // The sub-PDF has its own page numbers 1..n; map them back to the original pages afterwards.
      const local = batch.map((_, k) => k + 1);
      const result = await callStructured(
        {
          route: 'ingestVision',
          system: systemBlocks(VISION_TRANSCRIBE_SYSTEM),
          messages: [{ role: 'user', content: [source, { type: 'text', text: visionTranscribeUserText(local, 'page') }] }],
          schema: pageTranscriptionSchema,
        },
        { client: claude, onUsage, meta: { step: 'pdf_scanned_pages' } },
      );
      ctx.usage.push(...result.usage);
      for (const p of result.data.pages) {
        const original = batch[p.page - 1];
        if (original !== undefined) out.set(original, p.text);
      }
    } catch (err) {
      if (!options.onBatchError || !isSkippableVisionError(err)) throw err;
      options.onBatchError(err, batch);
    } finally {
      if (fileId) await claude.files.delete(fileId).catch((e: unknown) => console.warn('could not delete uploaded PDF', fileId, e));
    }
  }
  return out;
}

export interface PhotoInput {
  page: number;
  /** JPEG bytes (already resized). */
  jpeg: Buffer;
}

/** Transcribe photo scans in batches of at most 10 per Claude call. */
export async function transcribePhotos(ctx: ExtractContext, photos: PhotoInput[]): Promise<Transcribed> {
  const { claude, onUsage } = ctx.deps;
  const out: Transcribed = new Map();
  for (let i = 0; i < photos.length; i += PHOTOS_PER_REQUEST) {
    const batch = photos.slice(i, i + PHOTOS_PER_REQUEST);
    const content: BetaContentBlockParam[] = [];
    for (const photo of batch) {
      content.push({ type: 'text', text: `Photo ${photo.page}:` });
      content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photo.jpeg.toString('base64') } });
    }
    content.push({ type: 'text', text: visionTranscribeUserText(batch.map((p) => p.page), 'photo') });
    const result = await callStructured(
      { route: 'ingestVision', system: systemBlocks(VISION_TRANSCRIBE_SYSTEM), messages: [{ role: 'user', content }], schema: pageTranscriptionSchema },
      { client: claude, onUsage, meta: { step: 'photo_scans' } },
    );
    ctx.usage.push(...result.usage);
    const wanted = new Set(batch.map((p) => p.page));
    for (const p of result.data.pages) if (wanted.has(p.page)) out.set(p.page, p.text);
    await ctx.report?.(Math.min(1, (i + batch.length) / photos.length));
  }
  return out;
}
