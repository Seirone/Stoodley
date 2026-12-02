import { extractText, getDocumentProxy, getResolvedPDFJS } from 'unpdf';
import { permanent } from '../../lib/errors';
import { hasText, type ExtractContext, type PageExtraction, type PageText } from './types';
import { PdfSubsetError, transcribePdfPages } from './vision';

/**
 * A page counts as scanned only when it draws an image AND has (almost) no text layer. Blank pages, section
 * dividers and short text slides are NOT sent to vision: that would bill image tokens to OCR nothing.
 */
export const SCANNED_PAGE_MAX_CHARS = 10;

const nonSpaceLength = (text: string) => text.replace(/\s+/g, '').length;

/** unpdf (pdf.js) errors that mean "we cannot read this file" rather than a bug. */
function pdfError(err: unknown) {
  const name = (err as { name?: string } | null)?.name ?? '';
  const message = err instanceof Error ? err.message : String(err);
  if (name === 'PasswordException' || /password|encrypt/i.test(message)) {
    return permanent('unsupported_file', 'The PDF is password protected', err);
  }
  if (name === 'InvalidPDFException' || /invalid pdf|not a pdf|header/i.test(message)) {
    return permanent('unsupported_file', 'The file is not a readable PDF', err);
  }
  return permanent('extraction_failed', `Could not read the PDF: ${message.slice(0, 200)}`, err);
}

/** Which 1-based pages draw at least one image (pdf.js operator list). */
async function pagesWithImages(pdf: Awaited<ReturnType<typeof getDocumentProxy>>, candidates: number[]): Promise<Set<number>> {
  const { OPS } = await getResolvedPDFJS();
  const imageOps = new Set<number>(
    [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObjectGroup, OPS.paintImageMaskXObjectRepeat].filter(
      (op): op is number => typeof op === 'number',
    ),
  );
  const found = new Set<number>();
  for (const pageNumber of candidates) {
    const page = await pdf.getPage(pageNumber);
    const ops = await page.getOperatorList();
    if (ops.fnArray.some((fn: number) => imageOps.has(fn))) found.add(pageNumber);
    page.cleanup();
  }
  return found;
}

/**
 * Text per page with unpdf. Image-only pages (an image and no text) are transcribed by Claude vision (route
 * ingestVision), sending only those pages. Vision is best effort: when it is refused, truncated or rejected,
 * the text layer is kept. Only a document with no text at all fails.
 */
export async function extractPdf(buffer: Buffer, ctx: ExtractContext): Promise<PageExtraction> {
  let texts: string[];
  const scanned: number[] = [];
  try {
    // pdf.js takes ownership of (and may detach) the bytes it is given: hand it a copy, keep the original for vision.
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const result = await extractText(pdf, { mergePages: false });
    texts = result.text;
    const lowText = texts.flatMap((text, i) => (nonSpaceLength(text) <= SCANNED_PAGE_MAX_CHARS ? [i + 1] : []));
    if (lowText.length > 0) {
      const withImage = await pagesWithImages(pdf, lowText);
      scanned.push(...lowText.filter((p) => withImage.has(p)));
    }
    await pdf.cleanup();
  } catch (err) {
    throw pdfError(err);
  }
  await ctx.report?.(0.4);

  const visionErrors: unknown[] = [];
  const transcribed =
    scanned.length > 0
      ? await transcribePdfPages(ctx, buffer, scanned, {
          onBatchError: (err, pages) => {
            console.warn('vision skipped pages', pages[0], '-', pages[pages.length - 1], err);
            visionErrors.push(err);
          },
        })
      : new Map<number, string>();

  const pages: PageText[] = [];
  texts.forEach((text, i) => {
    const page = i + 1;
    // A short text layer (a page number) is kept when vision finds nothing more.
    const fromVision = transcribed.get(page);
    const chosen = fromVision && nonSpaceLength(fromVision) > nonSpaceLength(text) ? fromVision : text;
    if (hasText(chosen)) pages.push({ page, text: chosen });
  });
  // Nothing readable and vision failed: surface the vision error instead of a misleading "empty material".
  if (pages.length === 0 && visionErrors.length > 0) {
    const first = visionErrors[0];
    throw first instanceof PdfSubsetError ? permanent('extraction_failed', 'The scanned pages could not be extracted from the PDF', first) : first;
  }
  return { pages, pageCount: texts.length };
}
