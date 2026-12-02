import type { AdminClient, UserClient } from '@stoodley/workers/lib';
import { formatSourceLabel, toPgVector, embedQuery, type EmbeddingClient } from '@stoodley/workers/lib';
import { TUTOR_MATCH_COUNT } from '@stoodley/workers/prompts';

export const MIN_SIMILARITY = 0.25;

/** A retrieved chunk that becomes one citable document block. */
export interface RetrievedChunk {
  chunk_id: number;
  material_id: string;
  content: string;
  page: number | null;
  start_seconds: number | null;
  label: string;
}

type SourceKind = Parameters<typeof formatSourceLabel>[1];

/** Embed the question, search the course (RLS-scoped user client), drop weak matches and label the rest. */
export async function retrieveChunks(input: {
  voyage: EmbeddingClient;
  userClient: UserClient;
  admin: AdminClient;
  courseId: string;
  query: string;
}): Promise<RetrievedChunk[]> {
  const vector = await embedQuery(input.voyage, input.query);
  const { data, error } = await input.userClient.rpc('match_chunks', {
    query_embedding: toPgVector(vector),
    p_course_id: input.courseId,
    match_count: TUTOR_MATCH_COUNT,
  });
  if (error) throw new Error(`match_chunks failed: ${error.message}`);
  const matches = (data ?? []).filter((m) => m.similarity >= MIN_SIMILARITY);
  if (matches.length === 0) return [];

  const ids = [...new Set(matches.map((m) => m.material_id))];
  const { data: materials, error: materialsError } = await input.admin.from('materials').select('id, kind').in('id', ids);
  if (materialsError) throw new Error(`load materials failed: ${materialsError.message}`);
  const kinds = new Map((materials ?? []).map((m) => [m.id, m.kind as SourceKind]));

  return matches.map((m) => {
    const page = m.page ?? null;
    const start = m.start_seconds === null || m.start_seconds === undefined ? null : Number(m.start_seconds);
    return {
      chunk_id: Number(m.chunk_id),
      material_id: m.material_id,
      content: m.content,
      page,
      start_seconds: start,
      label: formatSourceLabel(m.material_title, kinds.get(m.material_id) ?? ('text' as SourceKind), page, start),
    };
  });
}
