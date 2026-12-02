import { EnvError } from '@stoodley/workers/lib';
import type { BillingErrorBody, BillingStore } from '@stoodley/core';

/** JSON response that is never cached (billing answers are per learner / per delivery). */
export function json(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function billingError(status: number, error: BillingErrorBody['error'], extra: { store?: BillingStore } = {}): Response {
  const body: BillingErrorBody = { error, ...extra };
  return json(status, body);
}

export function methodNotAllowed(): Response {
  return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } });
}

/** Names only: error messages from providers / the DB can carry PII. */
export function errName(err: unknown): string {
  return err instanceof Error ? err.name : 'unknown';
}

export { EnvError };
