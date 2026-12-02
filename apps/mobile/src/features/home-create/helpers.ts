import type { DbMaterialKind, DbStudySetKind, Material } from '@stoodley/core';

import type { IconName } from '@/components';
import type { AccentName } from '@/theme';

import type { RecentFile } from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** "Tuesday, Dec 1" from a YYYY-MM-DD day. */
export function longDate(day: string): string {
  const d = parseDay(day);
  return `${DAYS_LONG[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** "Thu, Dec 10 · 2:00 PM" (time omitted when the exam has none). */
export function examWhen(startsAt: string, hasTime: boolean): string {
  const d = new Date(startsAt);
  const date = `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  if (!hasTime) return date;
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${date} · ${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Whole calendar days from `today` (YYYY-MM-DD) to the exam's local date. */
export function daysUntil(today: string, startsAt: string): number {
  const t = parseDay(today);
  const e = new Date(startsAt);
  const a = Date.UTC(t.getFullYear(), t.getMonth(), t.getDate());
  const b = Date.UTC(e.getFullYear(), e.getMonth(), e.getDate());
  return Math.max(0, Math.round((b - a) / 86400000));
}

export const KIND_LABEL: Record<DbStudySetKind, string> = {
  notes: 'Notes',
  flashcards: 'Flashcards',
  quiz: 'Quiz',
  written_test: 'Written test',
  lesson: 'Lesson',
  podcast: 'Podcast',
};

export const KIND_ICON: Record<DbStudySetKind, IconName> = {
  notes: 'file-text',
  flashcards: 'cards',
  quiz: 'help-circle',
  written_test: 'edit-3',
  lesson: 'graduation-cap',
  podcast: 'headphones',
};

/** Where a study set opens. Null when the item has no study set yet (open the planner instead). */
export function studySetHref(kind: DbStudySetKind, id: string | null, courseId: string): string | null {
  if (!id) return null;
  switch (kind) {
    case 'flashcards':
      return `/deck/${id}/study`;
    case 'quiz':
      return `/quiz/${id}`;
    case 'written_test':
      return `/test/${id}`;
    case 'lesson':
      return `/tutor/${courseId}/lesson/${id}`;
    case 'notes':
      return `/notes/${id}`;
    case 'podcast':
      return `/podcasts/${id}`;
  }
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

const EXT_KIND: Record<string, Exclude<DbMaterialKind, 'text' | 'recording'>> = {
  pdf: 'pdf',
  ppt: 'slides',
  pptx: 'slides',
  key: 'slides',
  doc: 'doc',
  docx: 'doc',
  txt: 'doc',
  md: 'doc',
  rtf: 'doc',
  mp3: 'audio',
  m4a: 'audio',
  wav: 'audio',
  aac: 'audio',
  mp4: 'video',
  mov: 'video',
  m4v: 'video',
  webm: 'video',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  heic: 'image',
  webp: 'image',
};

export function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

export function materialKindFor(name: string, mime: string | null): Exclude<DbMaterialKind, 'text' | 'recording'> {
  const byExt = EXT_KIND[extOf(name)];
  if (byExt) return byExt;
  if (mime?.startsWith('audio/')) return 'audio';
  if (mime?.startsWith('video/')) return 'video';
  if (mime?.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  return 'doc';
}

const KIND_TILE: Record<DbMaterialKind, { ext: string; accent: AccentName }> = {
  pdf: { ext: 'PDF', accent: 'pink' },
  slides: { ext: 'PPT', accent: 'coral' },
  doc: { ext: 'DOC', accent: 'blue' },
  audio: { ext: 'M4A', accent: 'green' },
  video: { ext: 'MP4', accent: 'teal' },
  image: { ext: 'IMG', accent: 'amber' },
  text: { ext: 'TXT', accent: 'violet' },
  recording: { ext: 'REC', accent: 'green' },
};

export function tileFor(kind: DbMaterialKind, name?: string): { ext: string; accent: AccentName } {
  const base = KIND_TILE[kind];
  const e = name ? extOf(name).toUpperCase() : '';
  return e && e.length <= 4 && (kind === 'audio' || kind === 'doc' || kind === 'video' || kind === 'image') ? { ...base, ext: e } : base;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** A material already in the course, as a picker row. */
export function materialToRow(m: Material): RecentFile {
  const tile = tileFor(m.kind, m.title);
  const parts: string[] = [];
  const size = formatBytes(m.size_bytes);
  if (size) parts.push(size);
  if (m.page_count) parts.push(`${m.page_count} ${m.kind === 'slides' ? 'slides' : 'pages'}`);
  else if (m.duration_seconds) parts.push(`${Math.max(1, Math.round(m.duration_seconds / 60))} min`);
  else parts.push(shortDate(m.created_at));
  return { id: m.id, name: m.title, ext: tile.ext, accent: tile.accent, meta: parts.join(' · '), source: 'library' };
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
