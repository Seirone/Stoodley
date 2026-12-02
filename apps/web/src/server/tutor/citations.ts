import type { TutorCitation } from '@stoodley/core';
import type { RetrievedChunk } from './retrieval';

/** Minimal shape of a citation from the API; only `document_index` matters for plain-text documents. */
export interface RawCitation {
  document_index?: number | null;
}

/** Map a model citation to the retrieved chunk it points at (unknown index -> null, so it is ignored). */
export function chunkForCitation(citation: RawCitation, chunks: RetrievedChunk[]): RetrievedChunk | null {
  const i = citation.document_index;
  if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= chunks.length) return null;
  return chunks[i] ?? null;
}

/** DB/SSE shape of a chunk: page / start_seconds only when present. */
export function toTutorCitation(chunk: RetrievedChunk): TutorCitation {
  const out: TutorCitation = { chunk_id: chunk.chunk_id, material_id: chunk.material_id, label: chunk.label };
  if (chunk.page !== null) out.page = chunk.page;
  if (chunk.start_seconds !== null) out.start_seconds = chunk.start_seconds;
  return out;
}

/** Collects citations in first-seen order, deduped by chunk_id. */
export class CitationCollector {
  private readonly seen = new Map<number, TutorCitation>();

  constructor(private readonly chunks: RetrievedChunk[]) {}

  /** Returns the citation when it is new (so the caller can emit an SSE event), else null. */
  add(raw: RawCitation): TutorCitation | null {
    const chunk = chunkForCitation(raw, this.chunks);
    if (!chunk || this.seen.has(chunk.chunk_id)) return null;
    const citation = toTutorCitation(chunk);
    this.seen.set(chunk.chunk_id, citation);
    return citation;
  }

  list(): TutorCitation[] {
    return [...this.seen.values()];
  }
}
