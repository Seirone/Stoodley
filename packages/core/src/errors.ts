/** Typed error thrown by every query function in @stoodley/core. `code` is the RPC message for server errors. */

export const KNOWN_ERROR_CODES = [
  'not_authenticated',
  'quota_exceeded',
  'not_found',
  'forbidden',
  'conflict',
  'validation',
  'file_too_large',
  'already_finished',
  'already_submitted',
  'answer_locked',
  'attempt_finished',
  'empty_answer',
  'invalid_review',
  'object_not_found',
  'upload_failed',
  'unknown',
  // raised by the RPCs in supabase/migrations/*_views_rpcs.sql
  'answer_not_found',
  'attempt_not_found',
  'card_not_found',
  'course_not_found',
  'material_not_found',
  'materials_not_found',
  'thread_not_found',
  'question_not_in_quiz',
  'invalid_days',
  'invalid_materials',
  'invalid_message',
  'invalid_minutes',
  'invalid_outputs',
  'invalid_path',
  'invalid_timezone',
  'invalid_token',
  'text_required',
  'invalid_duration',
  'invalid_settings',
  'token_in_use',
  'too_many_jobs',
  'too_many_pending_uploads',
  // Phase 3 (docs/product-logic.md)
  'too_many_requests', //      request_replan more than once a minute
  'already_subscribed', //     web checkout while Pro is active from another store (HTTP 409)
  'no_billing_customer', //    web portal without a Stripe customer (HTTP 404)
  'billing_unavailable', //    billing routes not configured (HTTP 503)
  'checkout_failed',
  // Product gaps (migrations 20261204000100..0500)
  'invalid_url', //            addLinkMaterial / create_link_material: not a usable https link
  'unsupported_link', //       addLinkMaterial: not YouTube / not a direct audio or video file
  'invalid_title', //          create_link_material: title over 200 characters
  'invalid_ids', //            mark_notifications_read: more than 500 ids
] as const;

export type StoodleyErrorCode = (typeof KNOWN_ERROR_CODES)[number];

export interface QuotaDetails {
  metric: string;
  limit: number | null;
  used: number;
  plan: string;
}

export interface ErrorLike {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
}

export class StoodleyError extends Error {
  readonly code: StoodleyErrorCode | (string & {});
  readonly details?: string;
  readonly hint?: string;
  /** Present when code === 'quota_exceeded': what ran out (drives the paywall). */
  readonly quota?: QuotaDetails;
  readonly cause?: unknown;

  constructor(
    code: StoodleyError['code'],
    message: string,
    opts: { details?: string; hint?: string; quota?: QuotaDetails; cause?: unknown } = {},
  ) {
    super(message);
    this.name = 'StoodleyError';
    this.code = code;
    this.details = opts.details;
    this.hint = opts.hint;
    this.quota = opts.quota;
    this.cause = opts.cause;
  }
}

export function isStoodleyError(e: unknown): e is StoodleyError {
  return e instanceof StoodleyError;
}

const SNAKE_CODE = /^[a-z][a-z0-9_]{2,60}$/;

/** Convert a PostgREST / Storage / Auth error into a StoodleyError. */
export function toStoodleyError(err: unknown): StoodleyError {
  if (err instanceof StoodleyError) return err;
  const e = (err ?? {}) as ErrorLike;
  const message = typeof e.message === 'string' ? e.message : 'Unknown error';

  let code: string = 'unknown';
  if (SNAKE_CODE.test(message)) code = message; // RPC: raise exception 'quota_exceeded'
  else if (e.code === 'PGRST116') code = 'not_found';
  else if (e.code === '42501') code = 'forbidden';
  else if (e.code === '23505') code = 'conflict';
  else if (e.code === '22023') code = 'validation';

  let quota: QuotaDetails | undefined;
  if (code === 'quota_exceeded' && e.details) {
    try {
      quota = JSON.parse(e.details) as QuotaDetails;
    } catch {
      /* details not JSON; ignore */
    }
  }
  return new StoodleyError(code, message, {
    details: e.details ?? undefined,
    hint: e.hint ?? undefined,
    quota,
    cause: err,
  });
}
