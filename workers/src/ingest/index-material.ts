import type { ChunkDraft } from '../lib/contracts';
import type { WorkerDeps } from '../lib/deps';
import { embedDocuments, toPgVector } from '../lib/embeddings';
import { permanent } from '../lib/errors';
import { formatLocator, type MaterialKind } from '../lib/sources';

export const INSERT_BATCH_SIZE = 200;

/** Text that is embedded: `"<title> (<locator>)\n<content>"`; the stored content has no header. */
export function embeddingText(title: string, kind: MaterialKind, chunk: ChunkDraft): string {
  const locator = formatLocator(kind, chunk.page, chunk.startSeconds);
  return `${locator ? `${title} (${locator})` : title}\n${chunk.content}`;
}

export interface IndexArgs {
  userId: string;
  courseId: string;
  materialId: string;
  title: string;
  kind: MaterialKind;
  chunks: ChunkDraft[];
  /** Overall progress 0..1 across embedding and writing. */
  onProgress?: (fraction: number) => void | Promise<void>;
}

/**
 * Embed the chunks with Voyage, then REPLACE the material's chunks (delete, insert in batches of 200), so a
 * re-run is idempotent. Embedding happens first: a failed embedding leaves the previous chunks untouched.
 * A material deleted mid-run (foreign key 23503 on insert) is `permanent('not_found')`.
 */
export async function indexMaterialChunks(deps: WorkerDeps, args: IndexArgs): Promise<void> {
  const texts = args.chunks.map((c) => embeddingText(args.title, args.kind, c));
  let reported = 0;
  const vectors = await embedDocuments(deps.voyage, texts, (done, total) => {
    reported = (done / total) * 0.8;
    void args.onProgress?.(reported);
  });

  const del = await deps.db.from('material_chunks').delete().eq('material_id', args.materialId);
  if (del.error) throw new Error(`delete old chunks: ${del.error.message}`);

  for (let i = 0; i < args.chunks.length; i += INSERT_BATCH_SIZE) {
    const rows = args.chunks.slice(i, i + INSERT_BATCH_SIZE).map((c, j) => ({
      user_id: args.userId,
      course_id: args.courseId,
      material_id: args.materialId,
      chunk_index: c.chunkIndex,
      content: c.content,
      page: c.page,
      start_seconds: c.startSeconds,
      end_seconds: c.endSeconds,
      token_count: c.tokenCount,
      embedding: toPgVector(vectors[i + j]!),
    }));
    const { error } = await deps.db.from('material_chunks').insert(rows);
    if (error) {
      if (error.code === '23503') throw permanent('not_found', 'The material was deleted while it was being processed');
      throw new Error(`insert chunks: ${error.message}`);
    }
    await args.onProgress?.(0.8 + 0.2 * Math.min(1, (i + rows.length) / args.chunks.length));
  }
}
