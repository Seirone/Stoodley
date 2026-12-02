import { hasText, type PageExtraction } from './types';

/** Typed notes: `materials.text_content` (the text kind has no storage object). */
export function extractText(textContent: string | null | undefined): PageExtraction {
  const text = textContent ?? '';
  return { pages: hasText(text) ? [{ page: null, text }] : [], pageCount: null };
}
