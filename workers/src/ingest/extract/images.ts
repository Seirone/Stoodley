import heicConvert from 'heic-convert';
import sharp from 'sharp';
import { permanent } from '../../lib/errors';
import type { AdminClient } from '../../lib/supabase';
import { downloadObject, listMaterialPages } from '../../lib/storage';
import { hasText, type ExtractContext, type PageExtraction, type PageText } from './types';
import { transcribePhotos, type PhotoInput } from './vision';

/** Longest edge sent to Claude. */
export const PHOTO_MAX_EDGE = 2000;
export const PHOTO_JPEG_QUALITY = 85;

/** HEIC / HEIF files carry an ISO-BMFF `ftyp` box with a heic-family brand. */
export function isHeic(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const box = Buffer.from(bytes.subarray(4, 12)).toString('latin1');
  if (!box.startsWith('ftyp')) return false;
  const brand = box.slice(4, 8);
  return ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand);
}

/** Any phone / scanner image -> JPEG q85 with the long edge <= 2000 px (EXIF rotation applied). */
export async function normalizePhoto(input: Buffer): Promise<Buffer> {
  let source: Buffer = input;
  if (isHeic(input)) {
    try {
      source = Buffer.from(await heicConvert({ buffer: new Uint8Array(input), format: 'JPEG', quality: 0.92 }));
    } catch (err) {
      throw permanent('unsupported_file', 'Could not decode the HEIC photo', err);
    }
  }
  try {
    return await sharp(source)
      .rotate()
      .resize({ width: PHOTO_MAX_EDGE, height: PHOTO_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: PHOTO_JPEG_QUALITY })
      .toBuffer();
  } catch (err) {
    throw permanent('unsupported_file', 'The photo could not be decoded as an image', err);
  }
}

/** Photo scans: every page of the material (original = photo 1, page-N = photo N) read by Claude vision. */
export async function extractImages(
  db: AdminClient,
  args: { userId: string; materialId: string; storagePath: string | null },
  ctx: ExtractContext,
): Promise<PageExtraction> {
  let pages = await listMaterialPages(db, args.userId, args.materialId);
  if (pages.length === 0 && args.storagePath) pages = [{ page: 1, path: args.storagePath }];
  if (pages.length === 0) throw permanent('not_found', 'The material has no photos in storage');

  const photos: PhotoInput[] = [];
  for (const [i, p] of pages.entries()) {
    const original = await downloadObject(db, 'materials', p.path);
    photos.push({ page: p.page, jpeg: await normalizePhoto(original) });
    await ctx.report?.(0.3 * ((i + 1) / pages.length));
  }

  const transcribed = await transcribePhotos(
    { ...ctx, report: (f) => ctx.report?.(0.3 + 0.7 * f) },
    photos,
  );
  const out: PageText[] = [];
  for (const photo of photos) {
    const text = transcribed.get(photo.page) ?? '';
    if (hasText(text)) out.push({ page: photo.page, text });
  }
  return { pages: out, pageCount: pages.length };
}
