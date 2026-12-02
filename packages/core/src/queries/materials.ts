import type { StoodleyClient } from '../client';
import { MAX_UPLOAD_BYTES } from '../constants';
import { StoodleyError } from '../errors';
import { classifyLink } from '../links';
import {
  bookmarkSchema,
  linkMaterialSchema,
  textMaterialSchema,
  type BookmarkInput,
  type LinkMaterialInput,
  type TextMaterialInput,
} from '../schemas';
import type { DbMaterialKind, Material, MaterialBookmark, MaterialWithTranscript, MediaMaterial } from '../types';
import {
  binarySize,
  check,
  currentUserId,
  defaultUploader,
  parseInput,
  unwrap,
  unwrapList,
  type BinaryFile,
  type FileUploader,
} from './_util';

export async function listMaterials(
  client: StoodleyClient,
  courseId: string,
  opts: { kind?: DbMaterialKind } = {},
): Promise<Material[]> {
  let q = client.from('materials').select('*').eq('course_id', courseId);
  if (opts.kind) q = q.eq('kind', opts.kind);
  return unwrapList(await q.order('created_at', { ascending: false }));
}

export async function getMaterial(client: StoodleyClient, id: string): Promise<MaterialWithTranscript> {
  const row = unwrap(await client.from('materials').select('*').eq('id', id).single());
  return row as unknown as MaterialWithTranscript;
}

/** Step 1 of every material: checks course ownership + quota, returns the row (status 'uploading', or 'uploaded' for text). */
export async function createMaterial(
  client: StoodleyClient,
  args: { course_id: string; kind: DbMaterialKind; title: string; mime_type?: string; size_bytes?: number; text_content?: string },
): Promise<Material> {
  if (args.size_bytes !== undefined && args.size_bytes > MAX_UPLOAD_BYTES) {
    throw new StoodleyError('file_too_large', 'file_too_large');
  }
  return unwrap(
    await client.rpc('create_material', {
      p_course_id: args.course_id,
      p_kind: args.kind,
      p_title: args.title,
      p_mime_type: args.mime_type,
      p_size_bytes: args.size_bytes,
      p_text_content: args.text_content,
    }),
  );
}

/** Step 2: the object is in Storage. Queues processing and returns the job id. */
export async function finishMaterialUpload(
  client: StoodleyClient,
  args: { material_id: string; storage_path: string; duration_seconds?: number; page_count?: number },
): Promise<string> {
  return unwrap(
    await client.rpc('finish_material_upload', {
      p_material_id: args.material_id,
      p_storage_path: args.storage_path,
      p_duration_seconds: args.duration_seconds,
      p_page_count: args.page_count,
    }),
  );
}

export interface UploadMaterialArgs {
  course_id: string;
  kind: Exclude<DbMaterialKind, 'text'>;
  title: string;
  file: BinaryFile;
  /** Original file name (informational; the storage object name is assigned by the server). */
  file_name: string;
  content_type?: string;
  duration_seconds?: number;
  page_count?: number;
}

export interface UploadMaterialOptions {
  /** Fraction 0..1. Byte-level only if the uploader reports it. */
  onProgress?: (fraction: number) => void;
  /** Inject a resumable TUS uploader for big files. Defaults to a single Storage upload. */
  uploader?: FileUploader;
}

/** create_material -> upload to materials/{user_id}/{material_id}/original (path from the server) -> finish_material_upload. */
export async function uploadMaterial(
  client: StoodleyClient,
  args: UploadMaterialArgs,
  opts: UploadMaterialOptions = {},
): Promise<{ material: Material; job_id: string }> {
  const size = binarySize(args.file);
  if (size > MAX_UPLOAD_BYTES) throw new StoodleyError('file_too_large', 'file_too_large');
  const material = await createMaterial(client, {
    course_id: args.course_id,
    kind: args.kind,
    title: args.title,
    mime_type: args.content_type,
    size_bytes: size,
  });
  // the server assigns the single upload path ({user_id}/{material_id}/original); Storage accepts nothing else
  const path = material.storage_path;
  if (!path) throw new StoodleyError('unknown', 'create_material returned no storage_path');
  await (opts.uploader ?? defaultUploader)({
    client,
    bucket: 'materials',
    path,
    file: args.file,
    contentType: args.content_type,
    onProgress: opts.onProgress,
  });
  const job_id = await finishMaterialUpload(client, {
    material_id: material.id,
    storage_path: path,
    duration_seconds: args.duration_seconds,
    page_count: args.page_count,
  });
  return { material: { ...material, status: 'uploaded', storage_path: path }, job_id };
}

/** Typed notes: processing is queued immediately by the server. */
export async function addTextMaterial(client: StoodleyClient, input: TextMaterialInput): Promise<Material> {
  const v = parseInput(textMaterialSchema, input);
  return createMaterial(client, { course_id: v.course_id, kind: 'text', title: v.title, text_content: v.text });
}

/**
 * Add a YouTube link or a direct https audio/video file link as a material (migration 20261204000100).
 * Classifies the URL (classifyLink), then create_link_material checks the course and the uploads quota, charges one
 * upload, inserts the material as 'uploaded' and queues process_material, exactly like finishMaterialUpload.
 * Watch progress / ready / failed on the material row as for uploads (materials.error codes: no_captions,
 * link_unavailable, unsupported_file, file_too_large, empty_transcript, transcription_failed...).
 *
 * Throws StoodleyError: 'validation' (bad input shape), 'invalid_url' | 'unsupported_link' (message = learner-facing
 * copy from LINK_ERROR_MESSAGES), 'course_not_found', 'quota_exceeded' (err.quota), 'too_many_jobs',
 * 'not_authenticated'.
 */
export async function addLinkMaterial(client: StoodleyClient, input: LinkMaterialInput): Promise<{ material: Material; job_id: string }> {
  const v = parseInput(linkMaterialSchema, input);
  const link = classifyLink(v.url);
  if (!link.ok) throw new StoodleyError(link.error, link.message);
  // YouTube without a title: the worker fills in the video title. Direct files default to their file name.
  const title = v.title ?? (link.type === 'media' ? link.suggestedTitle : undefined);
  const res = unwrap(
    await client.rpc('create_link_material', {
      p_course_id: v.courseId,
      p_url: link.url,
      p_kind: link.kind,
      p_title: title,
    }),
  ) as unknown as { material: Material; job_id: string };
  return { material: res.material, job_id: res.job_id };
}

const MEDIA_KINDS = ['audio', 'video', 'recording'] as const;

/**
 * The learner's video / audio / recording materials across all courses, newest first, with course name / colour
 * (Library "Videos"). Skips materials still uploading (an unfinished upload or a recording in progress) and archived
 * courses unless asked. `limit` 1..200 (default 50).
 */
export async function listMediaMaterials(
  client: StoodleyClient,
  opts: { limit?: number; kinds?: readonly ('audio' | 'video' | 'recording')[]; includeArchived?: boolean } = {},
): Promise<MediaMaterial[]> {
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 50), 1), 200);
  let q = client
    .from('material_overview')
    .select('*')
    .in('kind', [...(opts.kinds?.length ? opts.kinds : MEDIA_KINDS)])
    .neq('status', 'uploading');
  if (!opts.includeArchived) q = q.eq('course_is_archived', false);
  return unwrapList(await q.order('created_at', { ascending: false }).limit(limit)) as MediaMaterial[];
}

/** Call at "Start recording" so bookmarks have a material to attach to. */
export async function startRecording(client: StoodleyClient, courseId: string, title: string): Promise<Material> {
  return createMaterial(client, { course_id: courseId, kind: 'recording', title });
}

export async function finishRecording(
  client: StoodleyClient,
  materialId: string,
  file: BinaryFile,
  durationSeconds: number,
  opts: UploadMaterialOptions & { content_type?: string; file_name?: string } = {},
): Promise<{ job_id: string }> {
  const { storage_path: path } = unwrap(await client.from('materials').select('storage_path').eq('id', materialId).single());
  if (!path) throw new StoodleyError('not_found', 'material has no upload path');
  await (opts.uploader ?? defaultUploader)({
    client,
    bucket: 'materials',
    path,
    file,
    contentType: opts.content_type ?? 'audio/mp4',
    onProgress: opts.onProgress,
  });
  const job_id = await finishMaterialUpload(client, {
    material_id: materialId,
    storage_path: path,
    duration_seconds: Math.round(durationSeconds),
  });
  return { job_id };
}

export async function renameMaterial(client: StoodleyClient, id: string, title: string): Promise<Material> {
  const t = title.trim();
  if (t.length < 1 || t.length > 200) throw new StoodleyError('validation', 'title: must be 1-200 characters');
  return unwrap(await client.from('materials').update({ title: t }).eq('id', id).select('*').single());
}

/** Deletes the row and the Storage folder materials/{user_id}/{material_id}/. */
export async function removeMaterial(client: StoodleyClient, id: string): Promise<void> {
  const uid = await currentUserId(client);
  const folder = `${uid}/${id}`;
  const listed = await client.storage.from('materials').list(folder, { limit: 100 });
  if (!listed.error && listed.data.length > 0) {
    const rm = await client.storage.from('materials').remove(listed.data.map((o) => `${folder}/${o.name}`));
    if (rm.error) throw new StoodleyError('unknown', rm.error.message, { cause: rm.error });
  }
  check(await client.from('materials').delete().eq('id', id));
}

export async function materialSignedUrl(client: StoodleyClient, id: string, expiresInSeconds = 3600): Promise<string> {
  const m = unwrap(await client.from('materials').select('storage_path, source_url').eq('id', id).single());
  // link materials have no Storage object: play / open material.source_url instead
  if (!m.storage_path) throw new StoodleyError('not_found', m.source_url ? 'material is a link: use its source_url' : 'material has no file yet');
  const { data, error } = await client.storage.from('materials').createSignedUrl(m.storage_path, expiresInSeconds);
  if (error) throw new StoodleyError('not_found', error.message, { cause: error });
  return data.signedUrl;
}

/* ---------- bookmarks ("This will be on the exam") ---------- */

export async function listBookmarks(client: StoodleyClient, materialId: string): Promise<MaterialBookmark[]> {
  return unwrapList(await client.from('material_bookmarks').select('*').eq('material_id', materialId).order('at_seconds'));
}

export async function addBookmark(client: StoodleyClient, input: BookmarkInput): Promise<MaterialBookmark> {
  const v = parseInput(bookmarkSchema, input);
  return unwrap(await client.from('material_bookmarks').insert(v).select('*').single());
}

export async function updateBookmark(
  client: StoodleyClient,
  id: string,
  patch: { at_seconds?: number; label?: string },
): Promise<MaterialBookmark> {
  return unwrap(await client.from('material_bookmarks').update(patch).eq('id', id).select('*').single());
}

export async function removeBookmark(client: StoodleyClient, id: string): Promise<void> {
  check(await client.from('material_bookmarks').delete().eq('id', id));
}
