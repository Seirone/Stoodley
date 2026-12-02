import Anthropic from '@anthropic-ai/sdk';

/**
 * Stable, user-facing error codes. They are written to the target row's `error` column
 * (materials / study_sets / tutor_messages) and prefix `jobs.error`, so the apps can map them to copy.
 */
export const JOB_ERROR_CODES = [
  'unsupported_file', //   file type or content we cannot read
  'file_too_large', //     over a provider limit we cannot work around
  'empty_material', //     no text / speech found
  'extraction_failed', //  parser crashed on the file
  'transcription_failed',
  'empty_transcript',
  'no_captions', //        a YouTube link with no caption track (learner-facing copy: LINK_ERROR_MESSAGES.no_captions)
  'link_unavailable', //   a link we could not open: private / removed / restricted video, unreachable file
  'quota_exceeded', //     e.g. a recording much longer than the duration the client reported
  'materials_failed', //   every source material of a study set failed
  'invalid_settings',
  'content_refused', //    Claude stop_reason "refusal" (after the server-side fallback also declined)
  'generation_failed', //  model output unusable after retries (truncated, wrong shape)
  'tts_failed',
  'grading_failed',
  'not_found', //          the target row disappeared (learner deleted it)
  'dispatch_timeout', //   set by the SQL stale-job sweep, never by workers
  'internal_error',
] as const;
export type JobErrorCode = (typeof JOB_ERROR_CODES)[number];

/** An error with a stable code. `retryable: false` stops Trigger.dev retries (AbortTaskRunError). */
export class JobError extends Error {
  readonly code: JobErrorCode;
  readonly retryable: boolean;
  constructor(code: JobErrorCode, message?: string, options?: { retryable?: boolean; cause?: unknown }) {
    super(message ?? code, { cause: options?.cause });
    this.name = 'JobError';
    this.code = code;
    this.retryable = options?.retryable ?? false;
  }
}

/** Permanent failure: do not retry. */
export const permanent = (code: JobErrorCode, message?: string, cause?: unknown) =>
  new JobError(code, message, { retryable: false, cause });

/** Transient failure: let Trigger.dev retry with backoff. */
export const transient = (code: JobErrorCode, message?: string, cause?: unknown) =>
  new JobError(code, message, { retryable: true, cause });

/** Claude declined (stop_reason "refusal"), after the server-side fallback chain. Never retried. */
export class RefusalError extends JobError {
  constructor(
    readonly category: string | null,
    readonly route: string,
  ) {
    super('content_refused', `Claude declined the ${route} request (category: ${category ?? 'none'})`);
    this.name = 'RefusalError';
  }
}

/** The model hit max_tokens twice (the wrapper already retried once with a larger budget). */
export class TruncatedOutputError extends JobError {
  constructor(readonly route: string, readonly maxTokens: number) {
    super('generation_failed', `${route} output exceeded max_tokens=${maxTokens}`);
    this.name = 'TruncatedOutputError';
  }
}

/**
 * Should Trigger.dev retry this error? JobError says so explicitly. Provider errors: rate limits,
 * overloads, 5xx, timeouts and connection drops are transient; other 4xx are permanent.
 */
export function isRetryable(err: unknown): boolean {
  if (err instanceof JobError) return err.retryable;
  if (err instanceof Anthropic.APIConnectionError) return true; // includes APIConnectionTimeoutError
  if (err instanceof Anthropic.APIError) {
    const status = err.status ?? 0;
    return status === 408 || status === 409 || status === 429 || status >= 500 || status === 0;
  }
  const status = statusOf(err);
  if (status !== undefined) return status === 408 || status === 429 || status >= 500;
  // Unknown errors (network resets, Supabase fetch failures, JSON glitches): retry; attempts are capped.
  return true;
}

/** Best-effort HTTP status from SDK errors that are not Anthropic's (Voyage, Deepgram, ElevenLabs, Supabase). */
export function statusOf(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const e = err as { status?: unknown; statusCode?: unknown };
  if (typeof e.statusCode === 'number') return e.statusCode;
  if (typeof e.status === 'number') return e.status;
  return undefined;
}

/** Code to store on the job / target row for any thrown value. */
export function errorCodeOf(err: unknown): JobErrorCode {
  return err instanceof JobError ? err.code : 'internal_error';
}

/** Short message safe to store in `jobs.error` (no stack, bounded length). */
export function errorMessageOf(err: unknown, max = 1000): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.length > max ? `${msg.slice(0, max - 1)}…` : msg;
}
