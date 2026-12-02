import type { DbMaterialKind } from '@stoodley/core';

import type { Tone } from './types';

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

const EXT_KIND: Record<string, Exclude<DbMaterialKind, 'text' | 'recording'>> = {
  pdf: 'pdf', ppt: 'slides', pptx: 'slides', key: 'slides',
  doc: 'doc', docx: 'doc', txt: 'doc', md: 'doc', rtf: 'doc',
  mp3: 'audio', m4a: 'audio', wav: 'audio', aac: 'audio',
  mp4: 'video', mov: 'video', m4v: 'video', webm: 'video',
  png: 'image', jpg: 'image', jpeg: 'image', heic: 'image', webp: 'image',
};

export function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

export function materialKindFor(name: string, mime: string): Exclude<DbMaterialKind, 'text' | 'recording'> {
  const byExt = EXT_KIND[extOf(name)];
  if (byExt) return byExt;
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  return 'doc';
}

const BADGE: Record<Exclude<DbMaterialKind, 'text' | 'recording'>, { ext: string; tone: Tone }> = {
  pdf: { ext: 'PDF', tone: 'pink' },
  slides: { ext: 'PPT', tone: 'coral' },
  doc: { ext: 'DOC', tone: 'blue' },
  audio: { ext: 'AUD', tone: 'green' },
  video: { ext: 'VID', tone: 'teal' },
  image: { ext: 'IMG', tone: 'amber' },
};

export function badgeFor(kind: Exclude<DbMaterialKind, 'text' | 'recording'>) {
  return BADGE[kind];
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Shown when an upload or link import is blocked by the plan quota (same copy on both paths). */
export const QUOTA_MESSAGE = "You've used all the uploads in your plan for now.";

/** Learner copy for an addLinkMaterial failure (err.code from StoodleyError). */
export function linkErrorMessage(e: unknown): string {
  const err = e as { code?: string; message?: string };
  switch (err?.code) {
    case 'invalid_url':
    case 'unsupported_link':
      return err.message ?? 'That link can’t be added.';
    case 'quota_exceeded':
      return QUOTA_MESSAGE;
    case 'course_not_found':
      return 'That course no longer exists. Pick another one and try again.';
    case 'too_many_jobs':
      return 'You already have a lot of items processing. Try again in a few minutes.';
    case 'invalid_title':
    case 'validation':
      return 'Check the title: it needs to be 1 to 200 characters.';
    case 'not_authenticated':
      return 'Your session ended. Sign in again to add this link.';
    default:
      return err?.message ?? 'We couldn’t add this link. Try again.';
  }
}
