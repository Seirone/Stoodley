import { classifyLink, LINK_ERROR_MESSAGES } from '@stoodley/core';

/** YouTube video id of a link material's source_url, or null for direct files and uploads. */
export function youtubeIdOf(sourceUrl: string | null | undefined): string | null {
  if (!sourceUrl) return null;
  const c = classifyLink(sourceUrl);
  return c.ok && c.type === 'youtube' ? c.videoId : null;
}

export const youtubeThumb = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

export const youtubeEmbed = (videoId: string, start = 0) =>
  `https://www.youtube-nocookie.com/embed/${videoId}?rel=0${start > 0 ? `&start=${Math.floor(start)}&autoplay=1` : ''}`;

const COPY: Record<string, string> = {
  no_captions: LINK_ERROR_MESSAGES.no_captions,
  link_unavailable: LINK_ERROR_MESSAGES.link_unavailable,
  unsupported_file: "We can't process this one. Live streams and unsupported files can't be added, so try another link or upload the file.",
  file_too_large: 'This recording is too large or too long to process (the limit is 4 hours). Try a shorter recording.',
  empty_transcript: "We couldn't find any speech to transcribe in this recording.",
  transcription_failed: "We couldn't transcribe this recording. Try again, or upload the file instead.",
};

/** Learner copy for a failed material's `materials.error` code. */
export function materialErrorCopy(code: string | null | undefined): string {
  return (code && COPY[code]) || 'This lecture could not be processed.';
}
