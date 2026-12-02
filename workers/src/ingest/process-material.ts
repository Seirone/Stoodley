import { classifyLink, type Json } from '@stoodley/core';
import { sumUsage, type UsageRecord } from '../lib/claude';
import type { ChunkDraft, TranscriptSegment, TranscriptionResult } from '../lib/contracts';
import type { WorkerDeps } from '../lib/deps';
import { z } from 'zod';
import { permanent } from '../lib/errors';
import type { JobHandle } from '../lib/jobs';
import { createDeepgram, type DeepgramLike } from '../lib/providers';
import type { MaterialKind } from '../lib/sources';
import { downloadObject } from '../lib/storage';
import { PROMPT_VERSION } from '../prompts';
import { assertRecordingDuration, transcribeMaterial, transcribeYouTube } from '../transcription';
import { createYouTube, type YouTubeLike } from '../lib/youtube';
import { chunkPages, chunkTranscript } from './chunk';
import { extractDocx } from './extract/docx';
import { extractImages } from './extract/images';
import { extractPdf } from './extract/pdf';
import { extractPptx } from './extract/pptx';
import { extractText } from './extract/text';
import { MAX_DOCUMENT_BYTES, type ExtractContext, type PageExtraction } from './extract/types';
import { indexMaterialChunks } from './index-material';
import { extractTopics } from './topics';

/**
 * WorkerDeps plus the Deepgram client (created lazily with createDeepgram() when a media file needs it) and the
 * YouTube captions provider (created lazily with createYouTube() for YouTube link materials).
 */
export interface ProcessMaterialDeps extends WorkerDeps {
  deepgram?: DeepgramLike;
  youtube?: YouTubeLike;
}

const DEFAULT_MIME: Record<MaterialKind, string> = {
  pdf: 'application/pdf',
  slides: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  audio: 'audio/mpeg',
  video: 'video/mp4',
  recording: 'audio/webm',
  image: 'image/jpeg',
  text: 'text/plain',
};

/** `materials.mime_type` is nullable: fall back to a type inferred from the kind. */
export const mimeTypeFor = (kind: MaterialKind, mimeType: string | null | undefined): string => mimeType || DEFAULT_MIME[kind];

/** Checkpoints written by an attempt so a Trigger.dev retry does not pay Deepgram / vision again (F5). */
const segmentsSchema = z.array(z.object({ start: z.number(), end: z.number(), text: z.string() }));
const extractedSchema = z.object({
  pages: z.array(z.object({ page: z.number().nullable(), text: z.string() })),
  pageCount: z.number().nullable(),
});
const checkpointSchema = z.object({ extracted: extractedSchema });

const isMedia = (kind: MaterialKind): kind is 'audio' | 'video' | 'recording' => kind === 'audio' || kind === 'video' || kind === 'recording';

/**
 * process_material (docs/ai-pipeline.md 5.1). A pure function of its deps: claimed job in, jobs.output out.
 * Side effects in order: media: materials.transcript + duration_seconds (right after Deepgram); documents with vision:
 * jobs.output checkpoint; material_chunks replaced; topics ensured (best effort); finally the material becomes `ready`.
 * On a retry (attempts > 1) the saved transcript / extraction is reused instead of paying the providers again.
 */
export async function processMaterialJob(deps: ProcessMaterialDeps, job: JobHandle<'process_material'>): Promise<Json> {
  const { db } = deps;
  const usage: UsageRecord[] = [];
  await job.progress(5, 'Reading your file', { force: true });

  // Everything comes from the material row (its own user_id / course_id / storage_path), never from the job input.
  const { data: material, error } = await db.from('materials').select('*').eq('id', job.input.material_id).maybeSingle();
  if (error) throw new Error(`load material: ${error.message}`);
  if (!material) throw permanent('not_found', 'The material no longer exists');

  const kind = material.kind;
  const base = { userId: material.user_id, courseId: material.course_id, materialId: material.id };

  let chunks: ChunkDraft[];
  let pageCount: number | null = null;
  let transcript: TranscriptSegment[] | null = null;
  let measuredSeconds: number | null = null;

  if (isMedia(kind)) {
    const sourceUrl = material.source_url ?? null;
    if (!material.storage_path && !sourceUrl) throw permanent('not_found', 'The material has no uploaded file');
    // Link materials (create_link_material): re-classify; never trust the stored kind/URL pair blindly.
    const link = sourceUrl ? classifyLink(sourceUrl) : null;
    if (link && !link.ok) throw permanent('unsupported_file', link.message);
    const saved = job.row.attempts > 1 ? segmentsSchema.safeParse(material.transcript) : null;
    if (saved?.success && saved.data.length > 0) {
      // A previous attempt already transcribed (and passed the duration check): reuse it, skip Deepgram.
      transcript = saved.data;
      measuredSeconds = material.duration_seconds ?? Math.round(saved.data[saved.data.length - 1]!.end);
      chunks = chunkTranscript(saved.data);
    } else {
      let result: TranscriptionResult;
      let sourceTitle: string | null = null;
      if (link?.ok && link.type === 'youtube') {
        await job.progress(10, 'Reading captions', { force: true });
        const yt = await transcribeYouTube({ youtube: deps.youtube ?? createYouTube() }, { materialId: material.id, videoId: link.videoId });
        result = yt;
        sourceTitle = yt.title;
      } else {
        await job.progress(10, 'Transcribing audio', { force: true });
        result = await transcribeMaterial(
          { db, deepgram: deps.deepgram ?? createDeepgram() },
          {
            userId: material.user_id,
            materialId: material.id,
            kind,
            storagePath: link?.ok ? null : material.storage_path,
            sourceUrl: link?.ok ? link.url : null,
            mimeType: mimeTypeFor(kind, material.mime_type),
          },
        );
      }
      // A recording much longer than the duration it was charged for fails here (quota_exceeded, permanent).
      if (kind === 'recording') assertRecordingDuration(kind, material.duration_seconds, result.durationSeconds);
      transcript = result.segments;
      measuredSeconds = Math.round(result.durationSeconds);
      // Save right away: anything that fails later must not re-bill Deepgram on retry.
      // A link added without a title takes the video's own title.
      const title = job.input.title_from_source && sourceTitle ? sourceTitle.slice(0, 200) : undefined;
      await saveTranscript(db, material.id, transcript, measuredSeconds, title);
      if (title) material.title = title;
      chunks = chunkTranscript(result.segments);
    }
    await job.progress(55, 'Transcribing audio');
  } else {
    await job.progress(10, 'Extracting text', { force: true });
    const ctx: ExtractContext = {
      deps,
      usage,
      report: (fraction) => job.progress(10 + 45 * Math.min(1, Math.max(0, fraction)), 'Extracting text'),
    };
    const saved = job.row.attempts > 1 ? checkpointSchema.safeParse(job.row.output) : null;
    let extraction: PageExtraction;
    if (saved?.success) {
      extraction = saved.data.extracted;
    } else {
      extraction = await extract(deps, material, ctx);
      // Vision costs money: keep what it produced so a retry (e.g. after a Voyage 429) starts at embedding.
      if (usage.length > 0) await job.checkpoint({ extracted: extraction as unknown as Json });
    }
    pageCount = extraction.pageCount;
    chunks = chunkPages(extraction.pages);
    await job.progress(58, 'Extracting text');
  }

  if (chunks.length === 0) throw permanent(isMedia(kind) ? 'empty_transcript' : 'empty_material', 'No text was found in this material');

  await job.progress(60, 'Indexing', { force: true });
  await indexMaterialChunks(deps, {
    ...base,
    title: material.title,
    kind,
    chunks,
    onProgress: (fraction) => job.progress(60 + 30 * fraction, 'Indexing'),
  });

  await job.progress(95, 'Finding topics', { force: true });
  const topics = await extractTopics(deps, {
    ...base,
    title: material.title,
    kind,
    pageCount,
    durationSeconds: measuredSeconds ?? material.duration_seconds,
    chunks,
  });
  usage.push(...topics.usage);

  const patch: { status: 'ready'; progress: number; processed_at: string; error: null; page_count?: number; duration_seconds?: number } = {
    status: 'ready',
    progress: 100,
    processed_at: new Date().toISOString(),
    error: null,
  };
  if (pageCount !== null) patch.page_count = pageCount;
  if (measuredSeconds !== null) patch.duration_seconds = measuredSeconds;
  const { data: updated, error: readyError } = await db.from('materials').update(patch).eq('id', material.id).select('id');
  if (readyError) throw new Error(`mark material ready: ${readyError.message}`);
  if (!updated || updated.length === 0) throw permanent('not_found', 'The material was deleted while it was being processed');

  return {
    chunk_count: chunks.length,
    page_count: pageCount,
    duration_seconds: measuredSeconds ?? material.duration_seconds ?? null,
    topics: topics.topics,
    usage: sumUsage(usage),
    prompt_version: PROMPT_VERSION,
  };
}

/** Extraction for the non-media kinds (docs/ai-pipeline.md 5.1 table). */
async function extract(
  deps: WorkerDeps,
  material: { id: string; user_id: string; kind: MaterialKind; storage_path: string | null; size_bytes: number | null; text_content: string | null },
  ctx: ExtractContext,
): Promise<PageExtraction> {
  const kind = material.kind;
  if (kind === 'text') return extractText(material.text_content);

  if (kind === 'image') {
    return extractImages(deps.db, { userId: material.user_id, materialId: material.id, storagePath: material.storage_path }, ctx);
  }

  if (!material.storage_path) throw permanent('not_found', 'The material has no uploaded file');
  // Documents are parsed in memory: check the recorded size before downloading, and the real size after.
  if ((material.size_bytes ?? 0) > MAX_DOCUMENT_BYTES) throw permanent('file_too_large', 'Documents over 150 MB cannot be processed');
  const file = await downloadObject(deps.db, 'materials', material.storage_path);
  if (file.length > MAX_DOCUMENT_BYTES) throw permanent('file_too_large', 'Documents over 150 MB cannot be processed');

  switch (kind) {
    case 'pdf':
      return extractPdf(file, ctx);
    case 'slides':
      return extractPptx(file);
    case 'doc':
      return extractDocx(file);
    default:
      throw permanent('unsupported_file', `Cannot extract text from a ${kind} material`);
  }
}

async function saveTranscript(
  db: WorkerDeps['db'],
  materialId: string,
  transcript: TranscriptSegment[],
  durationSeconds: number,
  title?: string,
): Promise<void> {
  const { data, error } = await db
    .from('materials')
    .update({ transcript: transcript as unknown as Json, duration_seconds: durationSeconds, ...(title ? { title } : {}) })
    .eq('id', materialId)
    .select('id');
  if (error) throw new Error(`save transcript: ${error.message}`);
  if (!data || data.length === 0) throw permanent('not_found', 'The material was deleted while it was being processed');
}
