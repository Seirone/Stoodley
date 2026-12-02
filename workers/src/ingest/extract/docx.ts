import mammoth from 'mammoth';
import { permanent } from '../../lib/errors';
import { hasText, type PageExtraction } from './types';

/** Plain text of a .docx (paragraphs separated by blank lines). Documents have no page numbers. */
export async function extractDocx(buffer: Buffer): Promise<PageExtraction> {
  let value: string;
  try {
    ({ value } = await mammoth.extractRawText({ buffer }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/zip|central directory|end of data|not a valid/i.test(message)) {
      throw permanent('unsupported_file', 'The file is not a valid Word (.docx) document', err);
    }
    throw permanent('extraction_failed', `Could not read the document: ${message.slice(0, 200)}`, err);
  }
  return { pages: hasText(value) ? [{ page: null, text: value.trim() }] : [], pageCount: null };
}
