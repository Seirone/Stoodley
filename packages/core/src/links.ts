/**
 * Link import (migration 20261204000100_link_materials): which pasted links can become a material.
 * Pure: no network. The UIs call classifyLink() as the learner types; addLinkMaterial() and the worker call it too.
 *
 *   YouTube (youtube.com/watch, youtu.be, /shorts, /embed, /live, m./music./nocookie hosts) -> kind 'video'
 *   direct https audio file (.mp3 .m4a .aac .wav .ogg .oga .opus .flac .weba)              -> kind 'audio'
 *   direct https video file (.mp4 .m4v .mov .webm .mkv)                                     -> kind 'video'
 *   anything else                                                                           -> error
 */

/** Longest link we store (materials.source_url check). */
export const MAX_LINK_LENGTH = 2048;

export const LINK_AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'weba'] as const;
export const LINK_VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'mkv'] as const;

export type LinkErrorCode =
  /** Not a URL at all (or too long). */
  | 'invalid_url'
  /** A URL, but not one we can import (web page, playlist, http:// media file, private host...). */
  | 'unsupported_link';

export type LinkClassification =
  | {
      ok: true;
      type: 'youtube';
      kind: 'video';
      /** Canonical https://www.youtube.com/watch?v=<id>. This is what is stored. */
      url: string;
      videoId: string;
      /** Placeholder until the worker reads the real video title. */
      suggestedTitle: string;
    }
  | {
      ok: true;
      type: 'media';
      kind: 'audio' | 'video';
      /** The link as given (trimmed, https). */
      url: string;
      /** File name without extension, e.g. "Week 1 lecture". */
      suggestedTitle: string;
    }
  | { ok: false; error: LinkErrorCode; /** Learner-facing explanation. */ message: string };

/** Learner-facing copy for the link errors (classifyLink, addLinkMaterial, worker failures on link materials). */
export const LINK_ERROR_MESSAGES = {
  invalid_url: "That doesn't look like a link. Paste the full address, starting with https://.",
  unsupported_link: 'Only YouTube links and direct links to audio or video files (like .mp3 or .mp4) can be added.',
  not_https: 'Direct file links must start with https://.',
  youtube_playlist: 'Paste a link to a single YouTube video, not a playlist or channel.',
  /** Worker: process_material failed with materials.error = 'no_captions'. */
  no_captions: "This video has no captions, so it can't be turned into notes yet. Upload the video file instead.",
  /** Worker: materials.error = 'link_unavailable' (private, removed, region/age-restricted, unreachable). */
  link_unavailable: "We couldn't open this link. Check that it's public and still available, or upload the file instead.",
  /** Worker: a live or upcoming YouTube stream (materials.error = 'unsupported_file'). */
  live_stream: "Live streams can't be added. Try again once the recording is available.",
} as const;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const fail = (error: LinkErrorCode, message: string): LinkClassification => ({ ok: false, error, message });

/** The YouTube video id of a link, or null. Accepts the common URL shapes. */
export function youtubeVideoId(u: URL): string | null {
  const host = u.hostname.toLowerCase();
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const id = u.pathname.split('/')[1] ?? '';
    return VIDEO_ID.test(id) ? id : null;
  }
  if (!YOUTUBE_HOSTS.has(host)) return null;
  if (u.pathname === '/watch') {
    const id = u.searchParams.get('v') ?? '';
    return VIDEO_ID.test(id) ? id : null;
  }
  const m = /^\/(?:shorts|embed|live|v)\/([^/?#]+)/.exec(u.pathname);
  return m && VIDEO_ID.test(m[1]!) ? m[1]! : null;
}

function isYoutubeHost(host: string): boolean {
  return host === 'youtu.be' || host === 'www.youtu.be' || YOUTUBE_HOSTS.has(host);
}

/** Hosts we never hand to a fetcher: localhost, IP literals, single-label and internal names. */
function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (!h.includes('.')) return true; // single label ("intranet"), or an IPv6 literal (contains ':')
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return true; // IPv4 literal: direct files must use a domain name
  if (h.includes(':')) return true; // IPv6 literal
  return false;
}

function titleFromPath(pathname: string): string {
  const last = pathname.split('/').filter(Boolean).pop() ?? '';
  let name: string;
  try {
    name = decodeURIComponent(last);
  } catch {
    name = last;
  }
  const base = name.replace(/\.[^.]+$/, '').replace(/[_+]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (base || 'Linked media').slice(0, 200);
}

/**
 * Classify a pasted link. A missing scheme is treated as https:// ("youtu.be/abc..." works). YouTube links are
 * normalised to https://www.youtube.com/watch?v=<id> (so http:// YouTube links are fine); direct files must be https.
 */
export function classifyLink(input: string): LinkClassification {
  const raw = (input ?? '').trim();
  if (raw.length === 0 || raw.length > MAX_LINK_LENGTH || /\s/.test(raw)) return fail('invalid_url', LINK_ERROR_MESSAGES.invalid_url);
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    return fail('invalid_url', LINK_ERROR_MESSAGES.invalid_url);
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return fail('unsupported_link', LINK_ERROR_MESSAGES.unsupported_link);
  // "https://notalink", "localhost": no dot in the host
  if (!u.hostname.includes('.')) return fail('invalid_url', LINK_ERROR_MESSAGES.invalid_url);
  if (u.username || u.password) return fail('unsupported_link', LINK_ERROR_MESSAGES.unsupported_link);

  const host = u.hostname.toLowerCase();
  if (isYoutubeHost(host)) {
    const videoId = youtubeVideoId(u);
    if (!videoId) return fail('unsupported_link', LINK_ERROR_MESSAGES.youtube_playlist);
    return {
      ok: true,
      type: 'youtube',
      kind: 'video',
      url: `https://www.youtube.com/watch?v=${videoId}`,
      videoId,
      suggestedTitle: 'YouTube video',
    };
  }

  const ext = /\.([a-z0-9]{2,5})$/i.exec(u.pathname)?.[1]?.toLowerCase();
  const kind = ext && (LINK_AUDIO_EXTENSIONS as readonly string[]).includes(ext)
    ? 'audio'
    : ext && (LINK_VIDEO_EXTENSIONS as readonly string[]).includes(ext)
      ? 'video'
      : null;
  if (!kind) return fail('unsupported_link', LINK_ERROR_MESSAGES.unsupported_link);
  if (u.protocol !== 'https:') return fail('unsupported_link', LINK_ERROR_MESSAGES.not_https);
  if (isPrivateHost(host) || (u.port && u.port !== '443')) return fail('unsupported_link', LINK_ERROR_MESSAGES.unsupported_link);
  const url = u.toString();
  if (url.length > MAX_LINK_LENGTH) return fail('invalid_url', LINK_ERROR_MESSAGES.invalid_url);
  return { ok: true, type: 'media', kind, url, suggestedTitle: titleFromPath(u.pathname) };
}
