import type { BetaTextBlockParam } from '@anthropic-ai/sdk/resources/beta/messages';
import type { Database } from '@stoodley/core';
import type { AdminClient } from './supabase';
import { cacheControl, type CacheTtl } from './claude';

/**
 * Course material as Claude sees it. Built from `material_chunks` (the extracted text, in order, with
 * page / slide / timestamp locators) so every generator reads the same bytes: identical bytes across a
 * batch = one cache write, then cache reads (docs/ai-pipeline.md, "Prompt caching").
 */

export type MaterialKind = Database['public']['Enums']['material_kind'];

export interface SourceChunk {
  chunkId: number;
  index: number;
  content: string;
  page: number | null;
  startSeconds: number | null;
  endSeconds: number | null;
}

export interface SourceMaterial {
  id: string;
  /** Stable short reference shown to Claude ("M1", "M2", ...) in material order. */
  ref: string;
  title: string;
  kind: MaterialKind;
  pageCount: number | null;
  durationSeconds: number | null;
  chunks: SourceChunk[];
  bookmarks: { atSeconds: number; label: string }[];
  /** Chunks left out by the size budget (0 when the whole material is included). */
  omittedChunks: number;
}

/** Upper bound on material text per generation request (~150K tokens). Larger selections are sampled evenly. */
export const MAX_SOURCE_CHARS = 600_000;
const CHUNK_PAGE_SIZE = 1000;

/**
 * Load the `ready` materials among `materialIds` (owned by `userId`) with their chunks and bookmarks.
 * Order is deterministic (created_at, id) so the rendered prompt is byte-identical for every job in a batch.
 */
export async function loadSourceMaterials(db: AdminClient, args: { userId: string; materialIds: string[] }): Promise<SourceMaterial[]> {
  if (args.materialIds.length === 0) return [];
  const { data: rows, error } = await db
    .from('materials')
    .select('id, title, kind, status, page_count, duration_seconds, created_at')
    .eq('user_id', args.userId)
    .in('id', args.materialIds)
    .eq('status', 'ready')
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  if (error) throw new Error(`load materials: ${error.message}`);

  const out: SourceMaterial[] = [];
  for (const [i, m] of (rows ?? []).entries()) {
    const chunks: SourceChunk[] = [];
    for (let from = 0; ; from += CHUNK_PAGE_SIZE) {
      const { data, error: chunkError } = await db
        .from('material_chunks')
        .select('id, chunk_index, content, page, start_seconds, end_seconds')
        .eq('material_id', m.id)
        .order('chunk_index', { ascending: true })
        .range(from, from + CHUNK_PAGE_SIZE - 1);
      if (chunkError) throw new Error(`load chunks: ${chunkError.message}`);
      for (const c of data ?? []) {
        chunks.push({
          chunkId: c.id,
          index: c.chunk_index,
          content: c.content,
          page: c.page,
          startSeconds: c.start_seconds === null ? null : Number(c.start_seconds),
          endSeconds: c.end_seconds === null ? null : Number(c.end_seconds),
        });
      }
      if (!data || data.length < CHUNK_PAGE_SIZE) break;
    }
    const { data: marks } = await db
      .from('material_bookmarks')
      .select('at_seconds, label')
      .eq('material_id', m.id)
      .order('at_seconds', { ascending: true });
    out.push({
      id: m.id,
      ref: `M${i + 1}`,
      title: m.title,
      kind: m.kind,
      pageCount: m.page_count,
      durationSeconds: m.duration_seconds,
      chunks,
      bookmarks: (marks ?? []).map((b) => ({ atSeconds: Number(b.at_seconds), label: b.label })),
      omittedChunks: 0,
    });
  }
  return out;
}

/**
 * Keep the total text under `maxChars` by sampling chunks evenly inside each material, with a share
 * proportional to the material's size. Deterministic and independent of per-kind settings (focus
 * topics steer the instructions, not the selection) so a batch keeps one shared cache prefix.
 */
export function budgetSources(materials: SourceMaterial[], maxChars = MAX_SOURCE_CHARS): SourceMaterial[] {
  const sizes = materials.map((m) => m.chunks.reduce((n, c) => n + c.content.length, 0));
  const total = sizes.reduce((a, b) => a + b, 0);
  if (total <= maxChars) return materials;
  return materials.map((m, i) => {
    const size = sizes[i] ?? 0;
    const share = Math.floor((maxChars * size) / total);
    if (size <= share) return m;
    const keepRatio = share / size;
    const keepCount = Math.max(1, Math.floor(m.chunks.length * keepRatio));
    const stride = m.chunks.length / keepCount;
    const kept: SourceChunk[] = [];
    for (let k = 0; k < keepCount; k++) {
      const chunk = m.chunks[Math.floor(k * stride)];
      if (chunk) kept.push(chunk);
    }
    return { ...m, chunks: kept, omittedChunks: m.chunks.length - kept.length };
  });
}

/** "12:04" or "1:02:09". */
export function formatTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

const isTimed = (kind: MaterialKind) => kind === 'audio' || kind === 'video' || kind === 'recording';

/** Locator text for one position in a material: "p. 8", "slide 8", "photo 2", "31:44", or "". */
export function formatLocator(kind: MaterialKind, page: number | null | undefined, seconds: number | null | undefined): string {
  if (isTimed(kind)) return seconds !== null && seconds !== undefined && seconds >= 0 ? formatTimestamp(seconds) : '';
  if (page === null || page === undefined || page < 1) return '';
  if (kind === 'slides') return `slide ${page}`;
  if (kind === 'image') return `photo ${page}`;
  return `p. ${page}`;
}

/** Citation label shown in the apps: "Lecture 10 slides, p. 8" / "Lecture 14 audio, 31:44" / "Lab notes". */
export function formatSourceLabel(title: string, kind: MaterialKind, page?: number | null, seconds?: number | null): string {
  const locator = formatLocator(kind, page, seconds);
  return locator ? `${title}, ${locator}` : title;
}

/** Render one material as a text block with locator markers Claude can cite. */
export function renderMaterial(m: SourceMaterial): string {
  const title = m.title.replace(/"/g, "'");
  const lines: string[] = [`<material ref="${m.ref}" kind="${m.kind}" title="${title}">`];
  if (m.omittedChunks > 0) {
    lines.push(`(Excerpts: ${m.chunks.length} of ${m.chunks.length + m.omittedChunks} sections of this material are included.)`);
  }
  const bookmarks = [...m.bookmarks];
  let lastPage: number | null = null;
  for (const c of m.chunks) {
    if (isTimed(m.kind)) {
      while (bookmarks.length > 0 && c.startSeconds !== null && (bookmarks[0]?.atSeconds ?? Infinity) <= c.startSeconds) {
        const b = bookmarks.shift()!;
        lines.push(`[bookmark ${formatTimestamp(b.atSeconds)}] ${b.label}`);
      }
      const at = c.startSeconds !== null ? `[${formatTimestamp(c.startSeconds)}] ` : '';
      lines.push(`${at}${c.content}`);
    } else {
      if (c.page !== null && c.page !== lastPage) {
        lines.push(`[${formatLocator(m.kind, c.page, null)}]`);
        lastPage = c.page;
      }
      lines.push(c.content);
    }
  }
  for (const b of bookmarks) lines.push(`[bookmark ${formatTimestamp(b.atSeconds)}] ${b.label}`);
  lines.push('</material>');
  return lines.join('\n');
}

/**
 * Material content blocks for the first user turn, one text block per material, with the cache
 * breakpoint on the last one. Everything before and including it must be identical across a batch.
 */
export function renderSourceBlocks(materials: SourceMaterial[], ttl: CacheTtl = '5m'): BetaTextBlockParam[] {
  const blocks: BetaTextBlockParam[] = materials.map((m) => ({ type: 'text', text: renderMaterial(m) }));
  const last = blocks[blocks.length - 1];
  if (last) last.cache_control = cacheControl(ttl);
  return blocks;
}

/** A model-side reference to a place in the material (see schemas/common.ts `sourceRefSchema`). */
export interface SourceRef {
  material: string;
  page: number;
  seconds: number;
}

export interface ResolvedSource {
  materialId: string | null;
  page: number | null;
  startSeconds: number | null;
  label: string | null;
}

/**
 * Map Claude's `{ material: "M2", page: 8, seconds: -1 }` to DB columns + a display label.
 * Unknown refs resolve to nulls (never invent a material id). Page/time out of range are dropped.
 */
export function resolveSourceRef(materials: SourceMaterial[], ref: SourceRef | null | undefined): ResolvedSource {
  const none: ResolvedSource = { materialId: null, page: null, startSeconds: null, label: null };
  if (!ref) return none;
  const m = materials.find((x) => x.ref.toLowerCase() === ref.material.trim().toLowerCase());
  if (!m) return none;
  const timed = isTimed(m.kind);
  const page = !timed && Number.isInteger(ref.page) && ref.page >= 1 && (m.pageCount === null || ref.page <= m.pageCount) ? ref.page : null;
  const seconds =
    timed && Number.isFinite(ref.seconds) && ref.seconds >= 0 && (m.durationSeconds === null || ref.seconds <= m.durationSeconds + 5)
      ? Math.round(ref.seconds * 100) / 100
      : null;
  return { materialId: m.id, page, startSeconds: seconds, label: formatSourceLabel(m.title, m.kind, page, seconds) };
}
