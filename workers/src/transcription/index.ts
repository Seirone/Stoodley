/**
 * Deepgram prerecorded transcription (docs/ai-pipeline.md 5.2). Signatures are frozen: the ingest worker
 * imports transcribeMaterial and assertRecordingDuration.
 */
import { execFile } from 'node:child_process';
import { DEEPGRAM_MODEL, type DeepgramLike } from '../lib/providers';
import type { AdminClient } from '../lib/supabase';
import type { TranscriptionResult } from '../lib/contracts';
import { BUCKETS, createSignedUrl } from '../lib/storage';
import { JobError, permanent, statusOf, transient } from '../lib/errors';
import { detectedLanguage, mapResults, type DeepgramResults } from './deepgram-map';
import { isPublicHttpsUrl } from '../lib/url-guard';

export { transcribeYouTube, type YouTubeTranscription } from './youtube';

export interface TranscribeMaterialInput {
  userId: string;
  materialId: string;
  kind: 'audio' | 'video' | 'recording';
  /** materials.storage_path ({user_id}/{material_id}/original). Required unless sourceUrl is given. */
  storagePath?: string | null;
  /**
   * materials.source_url of a direct audio/video link (link materials): Deepgram fetches it directly instead of a
   * signed Storage URL. Must be a public https URL (checked with isPublicHttpsUrl before ffprobe touches it).
   */
  sourceUrl?: string | null;
  mimeType: string | null;
}

export interface TranscriptionDeps {
  db: AdminClient;
  deepgram: DeepgramLike;
  /** Media duration in seconds from a URL, or null when unknown. Default: ffprobe (see probeDurationSeconds). */
  probeDuration?: (url: string) => Promise<number | null>;
  /** SSRF guard for sourceUrl. Default: isPublicHttpsUrl (DNS: every address must be public). */
  isPublicUrl?: (url: string) => Promise<boolean>;
}

/** Longest audio / video we transcribe. Deepgram bills per second and a 500 MB low-bitrate file can run for days. */
export const MAX_MEDIA_SECONDS = 4 * 3600;

/**
 * Duration of the media behind a URL with ffprobe (installed by the ffmpeg build extension, trigger.config.ts).
 * Returns null when ffprobe is missing or cannot read the file: the cap is then not enforced (fail open), so
 * a missing binary never blocks every upload. The URL is never logged.
 */
export function probeDurationSeconds(url: string, opts: { remote?: boolean } = {}): Promise<number | null> {
  // Learner-supplied links: https only (no file:, concat:, or plain-http redirects to internal hosts).
  const remote = opts.remote ? ['-protocol_whitelist', 'https,tls,tcp'] : [];
  return new Promise((resolve) => {
    execFile(
      'ffprobe',
      ['-v', 'error', ...remote, '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', url],
      { timeout: 60_000, windowsHide: true },
      (error, stdout) => {
        if (error) {
          console.warn(
            'ffprobe unavailable or failed; duration cap not enforced:',
            (error as NodeJS.ErrnoException).code ?? error.message.split(url).join('<url>'),
          );
          return resolve(null);
        }
        const seconds = Number.parseFloat(stdout.trim());
        resolve(Number.isFinite(seconds) && seconds > 0 ? seconds : null);
      },
    );
  });
}

const SIGNED_URL_SECONDS = 3600;

/**
 * Transcribe one audio/video/recording material with Deepgram prerecorded (nova-3) from a signed
 * Storage URL. Returns timestamped segments + the measured duration. Throws JobError:
 * 'empty_transcript' (no speech), 'unsupported_file' (Deepgram 400 on the media), transient otherwise.
 */
export async function transcribeMaterial(deps: TranscriptionDeps, input: TranscribeMaterialInput): Promise<TranscriptionResult> {
  let url: string;
  const isLink = Boolean(input.sourceUrl);
  if (input.sourceUrl) {
    if (!(await (deps.isPublicUrl ?? isPublicHttpsUrl)(input.sourceUrl))) {
      throw permanent('link_unavailable', `The link is not a public https address (material ${input.materialId})`);
    }
    url = input.sourceUrl;
  } else if (input.storagePath) {
    url = await createSignedUrl(deps.db, BUCKETS.materials, input.storagePath, SIGNED_URL_SECONDS);
  } else {
    throw permanent('not_found', 'The material has no uploaded file');
  }

  // Deepgram bills per second of audio: refuse absurdly long media before paying for it.
  const seconds = await (deps.probeDuration ?? ((u: string) => probeDurationSeconds(u, { remote: isLink })))(url);
  if (seconds !== null && seconds > MAX_MEDIA_SECONDS) {
    throw permanent(
      'file_too_large',
      `The media is ${Math.round(seconds / 60)} minutes long; the limit is ${MAX_MEDIA_SECONDS / 3600} hours`,
    );
  }

  let response: unknown;
  try {
    response = await deps.deepgram.listen.v1.media.transcribeUrl(
      {
        url,
        model: DEEPGRAM_MODEL,
        smart_format: true,
        punctuate: true,
        paragraphs: true,
        utterances: true,
        detect_language: true,
      },
      // A client-side timeout does not stop Deepgram from working (and billing). No SDK retries here:
      // Trigger.dev's backoff is the only retry layer, so one file is billed at most once per attempt.
      { maxRetries: 0 },
    );
  } catch (err) {
    throw classifyDeepgramError(err, input.materialId, isLink);
  }

  const res = response as {
    metadata?: { duration?: number; request_id?: string };
    results?: DeepgramResults;
  } | null;
  if (!res || typeof res !== 'object' || !('results' in res) || !res.results) {
    throw permanent('transcription_failed', 'Deepgram returned no results');
  }

  const segments = mapResults(res.results);
  if (segments.length === 0) throw permanent('empty_transcript', 'no speech found in the media');

  const last = segments[segments.length - 1]!;
  return {
    segments,
    durationSeconds: res.metadata?.duration ?? last.end,
    language: detectedLanguage(res.results),
    requestId: res.metadata?.request_id ?? null,
  };
}

/** Map a Deepgram SDK failure to a JobError. Messages never include the signed URL. */
function classifyDeepgramError(err: unknown, materialId: string, isLink = false): JobError {
  if (err instanceof JobError) return err;
  const status = statusOf(err);
  const ctx = `material ${materialId}`;
  // A link Deepgram cannot fetch or decode: unreachable, not public, or not actually media.
  if (status === 400 && isLink) return permanent('link_unavailable', `Deepgram could not fetch or read the linked media (${ctx})`, err);
  if (status === 400) return permanent('unsupported_file', `Deepgram could not read the media (${ctx})`, err);
  if (status === 401 || status === 403) return permanent('transcription_failed', `Deepgram rejected our credentials (HTTP ${status})`, err);
  if (status === undefined || status === 408 || status === 429 || status >= 500) {
    return transient('transcription_failed', `Deepgram request failed${status ? ` (HTTP ${status})` : ''} (${ctx})`, err);
  }
  return permanent('transcription_failed', `Deepgram request failed (HTTP ${status}) (${ctx})`, err);
}

/**
 * Recordings are charged by the client-reported duration (finish_material_upload). Throws
 * JobError('quota_exceeded') when the measured duration is materially longer than the claim
 * (more than max(60 s, 10%)). No-op for kinds other than 'recording'.
 */
export function assertRecordingDuration(kind: string, claimedSeconds: number | null, measuredSeconds: number): void {
  if (kind !== 'recording') return;
  const claimed = claimedSeconds ?? 0;
  const allowance = Math.max(60, 0.1 * claimed);
  if (measuredSeconds > claimed + allowance) {
    throw permanent(
      'quota_exceeded',
      `recording is ${Math.round(measuredSeconds)} s but ${Math.round(claimed)} s was reported (allowed ${Math.round(claimed + allowance)} s)`,
    );
  }
}
