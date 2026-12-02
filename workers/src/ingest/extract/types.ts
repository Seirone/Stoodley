import type { UsageRecord } from '../../lib/claude';
import type { WorkerDeps } from '../../lib/deps';

/** Text of one page / slide / photo (1-based), or of a whole document when `page` is null. */
export interface PageText {
  page: number | null;
  text: string;
}

/** What an extractor returns: located text plus the page / slide / photo count when the format has one. */
export interface PageExtraction {
  pages: PageText[];
  pageCount: number | null;
}

/** Shared by the extractors that call Claude (scanned PDF pages, photo scans). */
export interface ExtractContext {
  deps: WorkerDeps;
  /** Every Claude call's usage record is pushed here (summed into jobs.output.usage). */
  usage: UsageRecord[];
  /** Progress inside the extraction stage, 0..1. */
  report?: (fraction: number) => void | Promise<void>;
}

/** Documents (pdf / slides / doc) are parsed in memory: refuse anything larger. */
export const MAX_DOCUMENT_BYTES = 150 * 1024 * 1024;

export const hasText = (text: string) => text.trim().length > 0;
