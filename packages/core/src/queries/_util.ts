import { StoodleyError, toStoodleyError, type ErrorLike } from '../errors';
import type { StoodleyClient } from '../client';
import type { Json } from '../database.types';
import type { ZodType, z } from 'zod';

/** Return `data` or throw a StoodleyError built from `error`. */
export function unwrap<T>(res: { data: T; error: ErrorLike | null }): NonNullable<T> {
  if (res.error) throw toStoodleyError(res.error);
  if (res.data === null || res.data === undefined) throw new StoodleyError('not_found', 'not_found');
  return res.data as NonNullable<T>;
}

/** Return a list result (empty list when no rows) or throw. */
export function unwrapList<T>(res: { data: T[] | null; error: ErrorLike | null }): T[] {
  if (res.error) throw toStoodleyError(res.error);
  return res.data ?? [];
}

/** Throw on error, ignore data (deletes, void RPCs). */
export function check(res: { error: ErrorLike | null }): void {
  if (res.error) throw toStoodleyError(res.error);
}

/** Like unwrap but returns null when nothing matched. */
export function unwrapMaybe<T>(res: { data: T; error: ErrorLike | null }): NonNullable<T> | null {
  if (res.error) throw toStoodleyError(res.error);
  return (res.data ?? null) as NonNullable<T> | null;
}

/** Validate user input with a zod schema; throws StoodleyError('validation'). */
export function parseInput<S extends ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) {
    throw new StoodleyError('validation', r.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '), {
      cause: r.error,
    });
  }
  return r.data;
}

/** The signed-in user's id, read from the local session (no network call). */
export async function currentUserId(client: StoodleyClient): Promise<string> {
  const { data, error } = await client.auth.getSession();
  if (error) throw toStoodleyError(error);
  const id = data.session?.user.id;
  if (!id) throw new StoodleyError('not_authenticated', 'not_authenticated');
  return id;
}

export function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

/** A binary payload the apps hand to upload functions (native apps read their file URI into one of these first). */
export type BinaryFile = Blob | ArrayBuffer | Uint8Array;

export function binarySize(file: BinaryFile): number {
  return file instanceof Blob ? file.size : file.byteLength;
}

export interface UploadArgs {
  client: StoodleyClient;
  bucket: 'materials' | 'avatars' | 'podcast-audio';
  path: string;
  file: BinaryFile;
  contentType?: string;
  /** 0..1 */
  onProgress?: (fraction: number) => void;
}

/** Pluggable file upload. Apps can inject a resumable (TUS) uploader for large files. */
export type FileUploader = (args: UploadArgs) => Promise<void>;

/** Default uploader: a single standard Storage upload (fine for small files; no byte-level progress). */
export const defaultUploader: FileUploader = async ({ client, bucket, path, file, contentType, onProgress }) => {
  onProgress?.(0);
  const { error } = await client.storage.from(bucket).upload(path, file, { contentType, upsert: false });
  if (error) throw new StoodleyError('upload_failed', error.message, { cause: error });
  onProgress?.(1);
};
