import { z } from 'zod';
import type { BillingPeriod } from './types';

/**
 * Billing contract shared by the apps, apps/web billing routes and tests (docs/product-logic.md section 3).
 * FROZEN by the architect: change only with a doc update. Prices live in App Store Connect, Google Play and
 * Stripe, never in code; only product / price identifiers appear here or in env.
 */

/** RevenueCat entitlement identifier that unlocks Pro (configure the same id in the RevenueCat dashboard). */
export const PRO_ENTITLEMENT_ID = 'pro';

/**
 * Store product ids (App Store / Play base plans). The mobile paywall shows the RevenueCat "default" offering;
 * these ids only map a product to a billing period on the server. Play subscriptions arrive as
 * "<subscription id>:<base plan id>" (e.g. "stoodley_pro:yearly").
 */
export const STORE_PRODUCT_IDS = {
  monthly: 'stoodley_pro_monthly',
  yearly: 'stoodley_pro_yearly',
} as const satisfies Record<BillingPeriod, string>;

export const BILLING_STORES = ['app_store', 'play_store', 'stripe', 'promotional'] as const;
export type BillingStore = (typeof BILLING_STORES)[number];

export const BILLING_PROVIDERS = ['stripe', 'revenuecat', 'manual'] as const;
export type BillingProvider = (typeof BILLING_PROVIDERS)[number];

/**
 * entitlements.status / billing_subscriptions.status.
 *   active        paid or trialing, renews (or not) at period_end
 *   grace_period  renewal failed, store grace period: still Pro until period_end (= grace end)
 *   billing_issue renewal failed, no grace: not Pro
 *   canceled      auto-renew off: still Pro until period_end
 *   expired       ended, refunded or charged back: not Pro
 */
export const ENTITLEMENT_STATUSES = ['active', 'grace_period', 'billing_issue', 'canceled', 'expired'] as const;
export type EntitlementStatus = (typeof ENTITLEMENT_STATUSES)[number];

/** Statuses that still grant Pro while period_end is in the future (mirror of private.subscription_is_effective). */
export const PRO_STATUSES: readonly EntitlementStatus[] = ['active', 'grace_period', 'canceled'];

/** Map a store / Stripe product or price lookup key to a billing period. Unknown -> null. */
export function billingPeriodForProduct(productId: string | null | undefined): BillingPeriod | null {
  if (!productId) return null;
  const id = productId.toLowerCase();
  if (/(year|annual|12m|p1y)/.test(id)) return 'yearly';
  if (/(month|1m\b|p1m)/.test(id)) return 'monthly';
  return null;
}

/**
 * One subscription as the webhooks normalise it before calling `billing_upsert_subscription(p_user_id, p_sub)`.
 * Serialised as JSON: timestamps are ISO strings.
 */
export interface SubscriptionSnapshot {
  provider: BillingProvider;
  /** Stripe subscription id | RevenueCat original_transaction_id | manual grant id. Unique per provider. */
  external_id: string;
  store: BillingStore;
  product_id: string | null;
  billing_period: BillingPeriod | null;
  status: EntitlementStatus;
  is_trial: boolean;
  /** When access ends (grace end while in grace). null only for open-ended manual grants. */
  period_end: string | null;
  will_renew: boolean;
  environment: 'production' | 'sandbox';
  /** Ordering guard: a snapshot older than the stored one is ignored (out-of-order webhooks). */
  event_at: string;
}

/* ---------- apps/web billing routes (request / response bodies) ---------- */

export const BILLING_ROUTES = {
  checkout: '/api/billing/checkout',
  portal: '/api/billing/portal',
  stripeWebhook: '/api/billing/stripe/webhook',
  revenuecatWebhook: '/api/billing/revenuecat/webhook',
} as const;

export const checkoutRequestSchema = z.object({ period: z.enum(['monthly', 'yearly']) });
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;
export interface CheckoutResponse {
  url: string;
}
export interface PortalResponse {
  url: string;
}
/** Error body of every billing route: `{ error: code, ...extra }`. */
export interface BillingErrorBody {
  error: 'unauthorized' | 'invalid_request' | 'already_subscribed' | 'no_billing_customer' | 'billing_unavailable' | 'checkout_failed';
  /** already_subscribed: the store that holds the active subscription. */
  store?: BillingStore;
}

/** Where the learner manages a store subscription ("Change plan", "Cancel subscription", "Billing history"). */
export function manageSubscriptionUrl(store: BillingStore | string | null | undefined, opts: { androidPackage?: string } = {}): string | null {
  switch (store) {
    case 'app_store':
      return 'https://apps.apple.com/account/subscriptions';
    case 'play_store':
      return opts.androidPackage
        ? `https://play.google.com/store/account/subscriptions?package=${encodeURIComponent(opts.androidPackage)}`
        : 'https://play.google.com/store/account/subscriptions';
    default:
      return null; // stripe: POST /api/billing/portal; promotional: nothing to manage
  }
}
