import { PRO_ENTITLEMENT_ID, billingPeriodForProduct, type BillingStore, type EntitlementStatus, type SubscriptionSnapshot } from '@stoodley/core';
import { z } from 'zod';

/** The fields of a RevenueCat webhook event that billing reads (unknown fields are kept and ignored). */
export const revenueCatEventSchema = z.looseObject({
  id: z.string().min(1).max(200),
  type: z.string().min(1).max(100),
  app_user_id: z.string().nullish(),
  original_app_user_id: z.string().nullish(),
  aliases: z.array(z.string()).nullish(),
  product_id: z.string().nullish(),
  entitlement_ids: z.array(z.string()).nullish(),
  entitlement_id: z.string().nullish(),
  store: z.string().nullish(),
  environment: z.string().nullish(),
  period_type: z.string().nullish(),
  event_timestamp_ms: z.number().nullish(),
  expiration_at_ms: z.number().nullish(),
  grace_period_expiration_at_ms: z.number().nullish(),
  cancel_reason: z.string().nullish(),
  original_transaction_id: z.string().nullish(),
  transferred_from: z.array(z.string()).nullish(),
  transferred_to: z.array(z.string()).nullish(),
});
export type RevenueCatEvent = z.infer<typeof revenueCatEventSchema>;

export const revenueCatBodySchema = z.object({ event: revenueCatEventSchema });

export type RevenueCatAction =
  /** Write the snapshot for the resolved user. `keepStatus`: SUBSCRIPTION_PAUSED, status comes from the stored row. */
  | { kind: 'upsert'; snapshot: SubscriptionSnapshot; keepStatus: boolean }
  | { kind: 'transfer'; from: string[]; to: string[] }
  /** Stored, acknowledged, no state change. `error` is recorded on the event row when set. */
  | { kind: 'record'; error?: string };

const ACTIVATING = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT', 'REFUND_REVERSED']);
const STATE_CHANGING = new Set([...ACTIVATING, 'CANCELLATION', 'BILLING_ISSUE', 'EXPIRATION', 'SUBSCRIPTION_PAUSED']);

export function storeFor(store: string | null | undefined): BillingStore | null {
  switch (store) {
    case 'APP_STORE':
    case 'MAC_APP_STORE':
      return 'app_store';
    case 'PLAY_STORE':
      return 'play_store';
    case 'PROMOTIONAL':
      return 'promotional';
    default:
      return null;
  }
}

/** Does the event concern the Pro entitlement? */
function touchesPro(event: RevenueCatEvent): boolean {
  const ids = [...(event.entitlement_ids ?? []), ...(event.entitlement_id ? [event.entitlement_id] : [])];
  return ids.includes(PRO_ENTITLEMENT_ID);
}

const iso = (ms: number) => new Date(ms).toISOString();

/** RevenueCat event -> what to do (docs/product-logic.md 3.4). Pure; user resolution happens in the caller. */
export function planRevenueCatEvent(event: RevenueCatEvent, now: Date): RevenueCatAction {
  if (event.type === 'TRANSFER') {
    return { kind: 'transfer', from: event.transferred_from ?? [], to: event.transferred_to ?? [] };
  }
  if (!STATE_CHANGING.has(event.type) || !touchesPro(event)) return { kind: 'record' };

  const store = storeFor(event.store);
  if (!store) return { kind: 'record', error: 'unsupported_store' };

  const nowMs = now.getTime();
  const expiration = event.expiration_at_ms ?? null;
  const graceEnd = event.grace_period_expiration_at_ms ?? null;
  let status: EntitlementStatus;
  let periodEnd: number | null;
  let willRenew = false;
  let keepStatus = false;

  if (ACTIVATING.has(event.type)) {
    status = 'active';
    periodEnd = expiration;
    willRenew = event.type !== 'TEMPORARY_ENTITLEMENT_GRANT';
  } else if (event.type === 'CANCELLATION') {
    if (event.cancel_reason === 'CUSTOMER_SUPPORT') {
      status = 'expired'; // refund: access ends now
      periodEnd = expiration !== null ? Math.min(expiration, nowMs) : nowMs;
    } else {
      status = 'canceled';
      periodEnd = expiration;
    }
  } else if (event.type === 'BILLING_ISSUE') {
    willRenew = true;
    if (graceEnd !== null && graceEnd > nowMs) {
      status = 'grace_period';
      periodEnd = graceEnd;
    } else {
      status = 'billing_issue';
      periodEnd = expiration ?? nowMs;
    }
  } else if (event.type === 'EXPIRATION') {
    status = 'expired';
    periodEnd = expiration ?? nowMs;
  } else {
    // SUBSCRIPTION_PAUSED: auto-renew stops, access runs to the end of the paid period, status stays as stored
    status = 'canceled';
    periodEnd = expiration;
    keepStatus = true;
  }
  if (periodEnd === null) return { kind: 'record', error: 'missing_expiration' };

  const productId = event.product_id ?? null;
  const appUserId = event.app_user_id ?? event.original_app_user_id ?? 'unknown';
  return {
    kind: 'upsert',
    keepStatus,
    snapshot: {
      provider: 'revenuecat',
      external_id: event.original_transaction_id || `rc:${appUserId}:${productId ?? 'unknown'}`,
      store,
      product_id: productId,
      billing_period: billingPeriodForProduct(productId),
      status,
      is_trial: event.period_type === 'TRIAL',
      period_end: iso(periodEnd),
      will_renew: willRenew,
      environment: event.environment === 'SANDBOX' ? 'sandbox' : 'production',
      event_at: iso(event.event_timestamp_ms ?? nowMs),
    },
  };
}

/** Candidate app user ids in resolution order: app_user_id, original_app_user_id, aliases (deduplicated). */
export function candidateUserIds(event: RevenueCatEvent): string[] {
  return [...new Set([event.app_user_id, event.original_app_user_id, ...(event.aliases ?? [])].filter((v): v is string => typeof v === 'string' && v !== ''))];
}
