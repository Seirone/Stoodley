import { VoyageAIClient } from 'voyageai';
import { readEnv } from './env';
import { transient } from './errors';

/**
 * Voyage AI embeddings. 1024 dimensions to match `material_chunks.embedding vector(1024)`.
 * Documents (chunks) and queries (tutor questions) use different `inputType`s; both live in one space.
 */
export const EMBEDDING_MODEL = 'voyage-4';
export const EMBEDDING_DIMENSIONS = 1024;
/** Per request: Voyage allows 1,000 inputs and 320K tokens for voyage-4; stay well under both. */
export const EMBED_BATCH_MAX_INPUTS = 128;
export const EMBED_BATCH_MAX_CHARS = 300_000; // ~75K tokens at ~4 chars/token

export type EmbeddingClient = Pick<VoyageAIClient, 'embed'>;

export function createVoyage(env: { VOYAGE_API_KEY: string } = readEnv(['VOYAGE_API_KEY'])): VoyageAIClient {
  return new VoyageAIClient({ apiKey: env.VOYAGE_API_KEY, maxRetries: 3, timeoutInSeconds: 120 });
}

/** Embed chunk texts (inputType "document"), batching under the request limits. Order is preserved. */
export async function embedDocuments(
  client: EmbeddingClient,
  texts: string[],
  onBatch?: (done: number, total: number) => void,
): Promise<number[][]> {
  const out: number[][] = [];
  for (const batch of batchTexts(texts)) {
    out.push(...(await embedBatch(client, batch, 'document')));
    onBatch?.(out.length, texts.length);
  }
  return out;
}

/** Embed one search query (inputType "query"). */
export async function embedQuery(client: EmbeddingClient, text: string): Promise<number[]> {
  const [vector] = await embedBatch(client, [text], 'query');
  if (!vector) throw transient('internal_error', 'Voyage returned no embedding');
  return vector;
}

/** pgvector literal for PostgREST inserts and the `match_chunks(query_embedding)` RPC argument. */
export function toPgVector(vector: number[]): string {
  if (vector.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`expected ${EMBEDDING_DIMENSIONS} dimensions, got ${vector.length}`);
  }
  return `[${vector.map((v) => (Number.isFinite(v) ? v : 0)).join(',')}]`;
}

/** Split texts into batches under both the input-count and the size limit. */
export function batchTexts(texts: string[], maxInputs = EMBED_BATCH_MAX_INPUTS, maxChars = EMBED_BATCH_MAX_CHARS): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let size = 0;
  for (const text of texts) {
    if (current.length > 0 && (current.length >= maxInputs || size + text.length > maxChars)) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(text);
    size += text.length;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

async function embedBatch(client: EmbeddingClient, input: string[], inputType: 'document' | 'query'): Promise<number[][]> {
  const response = await client.embed({
    input,
    model: EMBEDDING_MODEL,
    inputType,
    outputDimension: EMBEDDING_DIMENSIONS,
    truncation: true,
  });
  const data = [...(response.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  if (data.length !== input.length) {
    throw transient('internal_error', `Voyage returned ${data.length} embeddings for ${input.length} inputs`);
  }
  return data.map((d) => {
    const vector = d.embedding ?? [];
    if (vector.length !== EMBEDDING_DIMENSIONS) {
      throw transient('internal_error', `Voyage returned ${vector.length} dimensions`);
    }
    return vector;
  });
}
