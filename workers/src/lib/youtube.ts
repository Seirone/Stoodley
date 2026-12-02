import type { TranscriptSegment } from './contracts';

/**
 * YouTube metadata + captions for link materials (docs/ai-pipeline.md 5.1 "Links"). The worker never downloads the
 * video: it reads the public caption track. `YouTubeLike` is the seam tests fake; createYouTube() is the real one,
 * built on youtubei.js (InnerTube, the API the YouTube apps use; no API key).
 *
 * Caption source, in order: the transcript panel (InnerTube get_transcript), then the player's caption tracks
 * fetched as timedtext (json3, falling back to the XML format). Pure parsers below are exported for tests.
 */

export interface YouTubeCaptionTrack {
  baseUrl: string;
  languageCode: string;
  /** 'asr' = auto-generated. */
  kind?: string;
}

export interface YouTubeVideo {
  videoId: string;
  /** false: private, removed, age / region restricted, or YouTube refused us (playability status not OK). */
  playable: boolean;
  unavailableReason: string | null;
  title: string | null;
  durationSeconds: number | null;
  /** Live now or upcoming premiere/stream: no complete captions yet. */
  isLive: boolean;
  /** Caption language (BCP-47 code from the track) when known. */
  language: string | null;
  /** Raw caption cues in order (unmerged, cleaned). Empty = the video has no captions. */
  segments: TranscriptSegment[];
}

export interface YouTubeLike {
  getVideo(videoId: string): Promise<YouTubeVideo>;
}

/* ------------------------------------------------------------------ pure helpers */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, e: string) => {
    const lower = e.toLowerCase();
    if (lower in ENTITIES) return ENTITIES[lower]!;
    if (lower.startsWith('#x')) return String.fromCodePoint(Number.parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(Number.parseInt(lower.slice(1), 10));
    return m;
  });
}

/** One caption cue's text: entities decoded, tags and line breaks removed; '' for sound tags like "[Music]". */
export function cleanCaptionText(raw: string): string {
  // timedtext XML often double-encodes ("&amp;#39;"); styling tags (<i>, <font>, <s>) may arrive raw or encoded
  const text = decodeEntities(decodeEntities(raw))
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^(\[[^\]]*\]|\([^)]*\)|♪+|[\s♪])*$/.test(text)) return '';
  return text;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function cue(startSeconds: number, endSeconds: number, raw: string): TranscriptSegment | null {
  const text = cleanCaptionText(raw);
  if (!text || !Number.isFinite(startSeconds) || !Number.isFinite(endSeconds)) return null;
  const start = Math.max(0, startSeconds);
  return { start: round2(start), end: round2(Math.max(start, endSeconds)), text };
}

/** Transcript panel segments (youtubei.js TranscriptSegment: start_ms / end_ms strings + snippet text). */
export function segmentsFromTranscriptPanel(nodes: { start_ms: string | number; end_ms: string | number; text: string }[]): TranscriptSegment[] {
  return nodes
    .map((n) => cue(Number(n.start_ms) / 1000, Number(n.end_ms) / 1000, n.text))
    .filter((s): s is TranscriptSegment => s !== null);
}

/** timedtext fmt=json3: { events: [{ tStartMs, dDurationMs, segs: [{ utf8 }] }] }. */
export function parseJson3Captions(body: unknown): TranscriptSegment[] {
  const events = (body as { events?: unknown })?.events;
  if (!Array.isArray(events)) return [];
  const out: TranscriptSegment[] = [];
  for (const e of events as { tStartMs?: number; dDurationMs?: number; segs?: { utf8?: string }[] }[]) {
    if (!Array.isArray(e?.segs) || typeof e.tStartMs !== 'number') continue;
    const text = e.segs.map((s) => s?.utf8 ?? '').join('');
    const s = cue(e.tStartMs / 1000, (e.tStartMs + (e.dDurationMs ?? 0)) / 1000, text);
    if (s) out.push(s);
  }
  return out;
}

/** timedtext XML: <text start="1.2" dur="3.4">...</text> (format 1) or <p t="1200" d="3400">...</p> (format 3). */
export function parseXmlCaptions(xml: string): TranscriptSegment[] {
  const out: TranscriptSegment[] = [];
  for (const m of xml.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const start = Number(/\bstart="([\d.]+)"/.exec(m[1]!)?.[1]);
    const dur = Number(/\bdur="([\d.]+)"/.exec(m[1]!)?.[1] ?? 0);
    const s = cue(start, start + dur, m[2]!);
    if (s) out.push(s);
  }
  if (out.length > 0) return out;
  for (const m of xml.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const t = Number(/\bt="(\d+)"/.exec(m[1]!)?.[1]);
    const d = Number(/\bd="(\d+)"/.exec(m[1]!)?.[1] ?? 0);
    const s = cue(t / 1000, (t + d) / 1000, m[2]!);
    if (s) out.push(s);
  }
  return out;
}

/**
 * The caption track to read: a human-made track in the spoken language (the auto-generated track's language),
 * else any human-made track, else the auto-generated one. null when there are none.
 */
export function pickCaptionTrack(tracks: YouTubeCaptionTrack[] | undefined | null): YouTubeCaptionTrack | null {
  const list = (tracks ?? []).filter((t) => t && typeof t.baseUrl === 'string' && t.baseUrl);
  if (list.length === 0) return null;
  const asr = list.find((t) => t.kind === 'asr');
  const manual = list.filter((t) => t.kind !== 'asr');
  const spoken = asr?.languageCode.split('-')[0];
  return (spoken && manual.find((t) => t.languageCode.split('-')[0] === spoken)) || manual[0] || asr || null;
}

/** Add fmt=json3 to a timedtext URL. */
export function json3Url(baseUrl: string): string {
  const u = new URL(baseUrl, 'https://www.youtube.com');
  u.searchParams.set('fmt', 'json3');
  return u.toString();
}

/* ------------------------------------------------------------------ youtubei.js adapter */

/** The slice of youtubei.js the adapter uses (so tests can fake it without the network). */
export interface InnertubeLike {
  getInfo(videoId: string): Promise<{
    basic_info: { title?: string; duration?: number; is_live?: boolean; is_upcoming?: boolean };
    playability_status?: { status?: string; reason?: string };
    captions?: { caption_tracks?: { base_url: string; language_code: string; kind?: string }[] };
    getTranscript(): Promise<{
      transcript: { content: { body: { initial_segments: unknown[] } | null } | null };
    }>;
  }>;
}

export interface CreateYouTubeOptions {
  /** Defaults to youtubei.js Innertube.create(...) once per process. */
  innertube?: () => Promise<InnertubeLike>;
  fetch?: typeof fetch;
}

let sharedInnertube: Promise<InnertubeLike> | undefined;

async function defaultInnertube(): Promise<InnertubeLike> {
  sharedInnertube ??= import('youtubei.js').then(
    ({ Innertube }) =>
      Innertube.create({ retrieve_player: false, generate_session_locally: true, lang: 'en' }) as unknown as Promise<InnertubeLike>,
  );
  try {
    return await sharedInnertube;
  } catch (err) {
    sharedInnertube = undefined; // retry session creation on the next call
    throw err;
  }
}

function panelNodes(segments: unknown[]): { start_ms: string; end_ms: string; text: string }[] {
  const out: { start_ms: string; end_ms: string; text: string }[] = [];
  for (const s of segments) {
    const n = s as { start_ms?: string; end_ms?: string; snippet?: { toString(): string; text?: string } };
    if (n?.start_ms === undefined || n.end_ms === undefined || !n.snippet) continue; // section headers etc.
    out.push({ start_ms: n.start_ms, end_ms: n.end_ms, text: n.snippet.text ?? n.snippet.toString() });
  }
  return out;
}

/** The real provider. Network errors propagate (the caller treats them as transient). */
export function createYouTube(opts: CreateYouTubeOptions = {}): YouTubeLike {
  const getClient = opts.innertube ?? defaultInnertube;
  const doFetch = opts.fetch ?? fetch;
  return {
    async getVideo(videoId) {
      const yt = await getClient();
      const info = await yt.getInfo(videoId);
      const status = info.playability_status?.status ?? 'OK';
      const base = info.basic_info ?? {};
      const video: YouTubeVideo = {
        videoId,
        playable: status === 'OK' || status === 'LIVE_STREAM_OFFLINE',
        unavailableReason: status === 'OK' ? null : (info.playability_status?.reason ?? status),
        title: base.title?.trim() || null,
        durationSeconds: typeof base.duration === 'number' && base.duration > 0 ? base.duration : null,
        isLive: Boolean(base.is_live || base.is_upcoming || status === 'LIVE_STREAM_OFFLINE'),
        language: null,
        segments: [],
      };
      if (!video.playable || video.isLive) return video;

      const tracks: YouTubeCaptionTrack[] = (info.captions?.caption_tracks ?? []).map((t) => ({
        baseUrl: t.base_url,
        languageCode: t.language_code,
        kind: t.kind,
      }));
      const track = pickCaptionTrack(tracks);
      video.language = track?.languageCode ?? null;

      // 1. transcript panel
      try {
        const t = await info.getTranscript();
        video.segments = segmentsFromTranscriptPanel(panelNodes(t.transcript.content?.body?.initial_segments ?? []));
      } catch {
        // no transcript panel (or it failed): fall back to the caption track
      }
      if (video.segments.length > 0 || !track) return video;

      // 2. timedtext of the chosen track
      const res = await doFetch(json3Url(track.baseUrl), { headers: { 'Accept-Language': 'en' } });
      if (!res.ok) throw Object.assign(new Error(`timedtext HTTP ${res.status}`), { status: res.status });
      const body = await res.text();
      if (body.trim().startsWith('{')) {
        try {
          video.segments = parseJson3Captions(JSON.parse(body));
        } catch {
          video.segments = [];
        }
      } else {
        video.segments = parseXmlCaptions(body);
      }
      if (video.segments.length === 0 && body.trim().length === 0) {
        // YouTube answers 200 with an empty body when it wants a proof-of-origin token: not "no captions".
        throw Object.assign(new Error('timedtext returned an empty body'), { status: 503 });
      }
      return video;
    },
  };
}
