import type { AdminClient } from './supabase';
import { permanent, transient } from './errors';

/**
 * Supabase Storage helpers (docs/database.md section 7). Workers use the secret-key client, which
 * bypasses the storage policies, so every path is built from ids taken from the job's rows.
 */
export const BUCKETS = { materials: 'materials', podcastAudio: 'podcast-audio', avatars: 'avatars' } as const;
export type Bucket = (typeof BUCKETS)[keyof typeof BUCKETS];

/** `{user_id}/{material_id}/original` (assigned by create_material). */
export const materialOriginalPath = (userId: string, materialId: string) => `${userId}/${materialId}/original`;
/** Folder holding a material's objects (photo scans add `page-2` .. `page-30`). */
export const materialFolder = (userId: string, materialId: string) => `${userId}/${materialId}`;
/** `{user_id}/{study_set_id}.mp3` in the podcast-audio bucket. */
export const podcastAudioPath = (userId: string, studySetId: string) => `${userId}/${studySetId}.mp3`;

/**
 * Signed URL for a third party to fetch a private object (Deepgram prerecorded).
 * Keep it short-lived; one hour covers Deepgram's fetch of a 500 MB file.
 */
export async function createSignedUrl(db: AdminClient, bucket: Bucket, path: string, expiresInSeconds = 3600): Promise<string> {
  const { data, error } = await db.storage.from(bucket).createSignedUrl(path, expiresInSeconds);
  if (error || !data?.signedUrl) throw storageError('sign', bucket, path, error);
  return data.signedUrl;
}

/** Download an object into memory. Size-check first: the worker machine has limited RAM. */
export async function downloadObject(db: AdminClient, bucket: Bucket, path: string): Promise<Buffer> {
  const { data, error } = await db.storage.from(bucket).download(path);
  if (error || !data) throw storageError('download', bucket, path, error);
  return Buffer.from(await data.arrayBuffer());
}

export async function uploadObject(
  db: AdminClient,
  bucket: Bucket,
  path: string,
  body: Buffer | Uint8Array,
  contentType: string,
  options: { upsert?: boolean } = {},
): Promise<void> {
  // Retries of the same job overwrite their own output, so worker uploads upsert by default.
  const { error } = await db.storage.from(bucket).upload(path, body, { contentType, upsert: options.upsert ?? true });
  if (error) throw storageError('upload', bucket, path, error);
}

export async function removeObjects(db: AdminClient, bucket: Bucket, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await db.storage.from(bucket).remove(paths);
  if (error) throw storageError('remove', bucket, paths.join(','), error);
}

/**
 * Photo-scan pages of an image material in page order: `original` is page 1, `page-N` is page N.
 * Returns full object paths.
 */
export async function listMaterialPages(db: AdminClient, userId: string, materialId: string): Promise<{ page: number; path: string }[]> {
  const folder = materialFolder(userId, materialId);
  const { data, error } = await db.storage.from(BUCKETS.materials).list(folder, { limit: 100 });
  if (error) throw storageError('list', BUCKETS.materials, folder, error);
  const pages: { page: number; path: string }[] = [];
  for (const obj of data ?? []) {
    const page = obj.name === 'original' ? 1 : /^page-(\d{1,2})$/.exec(obj.name)?.[1];
    if (page === undefined) continue;
    pages.push({ page: Number(page), path: `${folder}/${obj.name}` });
  }
  return pages.sort((a, b) => a.page - b.page);
}

function storageError(op: string, bucket: string, path: string, error: unknown) {
  const message = error instanceof Error ? error.message : String((error as { message?: string } | null)?.message ?? error);
  const status = (error as { statusCode?: string | number; status?: number } | null)?.statusCode ?? (error as { status?: number } | null)?.status;
  // A missing object will not appear on retry; anything else might be transient.
  if (String(status) === '404' || /not.?found/i.test(message)) {
    return permanent('not_found', `storage ${op} ${bucket}/${path}: ${message}`);
  }
  return transient('internal_error', `storage ${op} ${bucket}/${path}: ${message}`);
}
