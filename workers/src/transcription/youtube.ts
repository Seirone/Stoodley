import { LINK_ERROR_MESSAGES } from '@stoodley/core';
import type { TranscriptionResult } from '../lib/contracts';
import { JobError, permanent, transient } from '../lib/errors';
import type { YouTubeLike } from '../lib/youtube';
import { mergeSegments } from './deepgram-map';

/** Longest YouTube video we import (same cap as uploaded media, MAX_MEDIA_SECONDS in ./index). */
const MAX_YOUTUBE_SECONDS = 4 * 3600;

export interface YouTubeTranscription extends TranscriptionResult {
  /** The video title from YouTube (null when unknown). */
  title: string | null;
}

/**
 * Transcript of a YouTube link material from its caption track (no Deepgram, no download). Segments are merged to
 * 5-30 s like Deepgram's. Throws JobError:
 *   link_unavailable (permanent: private / removed / restricted; transient: YouTube or network errors),
 *   unsupported_file (live or upcoming stream), file_too_large (over 4 h),
 *   no_captions (permanent; message = LINK_ERROR_MESSAGES.no_captions, shown to the learner).
 */
export async function transcribeYouTube(
  deps: { youtube: YouTubeLike },
  input: { materialId: string; videoId: string },
): Promise<YouTubeTranscription> {
  let video;
  try {
    video = await deps.youtube.getVideo(input.videoId);
  } catch (err) {
    if (err instanceof JobError) throw err;
    throw transient('link_unavailable', `Could not read YouTube video ${input.videoId} (material ${input.materialId})`, err);
  }

  if (!video.playable) {
    throw permanent('link_unavailable', `${LINK_ERROR_MESSAGES.link_unavailable} (YouTube: ${video.unavailableReason ?? 'unavailable'})`);
  }
  if (video.isLive) throw permanent('unsupported_file', LINK_ERROR_MESSAGES.live_stream);
  if (video.durationSeconds !== null && video.durationSeconds > MAX_YOUTUBE_SECONDS) {
    throw permanent(
      'file_too_large',
      `The video is ${Math.round(video.durationSeconds / 60)} minutes long; the limit is ${MAX_YOUTUBE_SECONDS / 3600} hours`,
    );
  }

  const segments = mergeSegments(video.segments);
  if (segments.length === 0) throw permanent('no_captions', LINK_ERROR_MESSAGES.no_captions);

  const last = segments[segments.length - 1]!;
  return {
    segments,
    durationSeconds: video.durationSeconds ?? last.end,
    language: video.language,
    requestId: null,
    title: video.title,
  };
}
