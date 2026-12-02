import type { BillingSubscription, Entitlement } from '../types';
import {
  BILLING_ROUTES,
  PRO_STATUSES,
  checkoutRequestSchema,
  type BillingErrorBody,
  type BillingStore,
  type CheckoutRequest,
  type CheckoutResponse,
  type EntitlementStatus,
  type PortalResponse,
} from '../billing';
import type { StoodleyClient } from '../client';
import { StoodleyError, toStoodleyError } from '../errors';
import { currentUserId, parseInput, unwrap, unwrapList } from './_util';

/**
 * Billing queries for the apps (docs/product-logic.md section 3). Owner: billing builder (A).
 *
 * Web purchases go through apps/web routes (Stripe Checkout / Customer Portal); mobile purchases go through the
 * RevenueCat SDK in the app (not in core). Either way the server webhooks update `entitlements`, which the apps
 * read here (or via getUsage().plan for gating).
 */

export interface BillingRouteOptions {
  /** Origin of apps/web, e.g. "https://app.stoodley.com" (web: '' for same-origin). */
  baseUrl: string;
  /** Injected fetch (tests / React Native). Defaults to globalThis.fetch. */
  fetch?: typeof fetch;
}

/** The learner's entitlement row (RLS: own row). */
export async function getEntitlement(client: StoodleyClient): Promise<Entitlement> {
  const userId = await currentUserId(client);
  return unwrap(await client.from('entitlements').select('*').eq('user_id', userId).maybeSingle());
}

/** Every store subscription on file (to warn about double subscriptions across stores). */
export async function listBillingSubscriptions(client: StoodleyClient): Promise<BillingSubscription[]> {
  return unwrapList(await client.from('billing_subscriptions').select('*').order('period_end', { ascending: false, nullsFirst: true }));
}

const ROUTE_ERRORS = new Set<string>([
  'unauthorized',
  'invalid_request',
  'already_subscribed',
  'no_billing_customer',
  'billing_unavailable',
  'checkout_failed',
] satisfies BillingErrorBody['error'][]);

/** POST a billing route with the session's access token and map the HTTP result to a typed value or StoodleyError. */
async function postBillingRoute(client: StoodleyClient, path: string, body: unknown, opts: BillingRouteOptions): Promise<{ url: string }> {
  const { data, error } = await client.auth.getSession();
  if (error) throw toStoodleyError(error);
  const token = data.session?.access_token;
  if (!token) throw new StoodleyError('not_authenticated', 'not_authenticated');

  const doFetch = opts.fetch ?? globalThis.fetch;
  let res: Response;
  try {
    res = await doFetch(`${opts.baseUrl.replace(/\/+$/, '')}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
  } catch (cause) {
    throw new StoodleyError('checkout_failed', 'network_error', { cause });
  }

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (res.ok) {
    const url = (payload as { url?: unknown } | null)?.url;
    if (typeof url !== 'string' || url === '') throw new StoodleyError('checkout_failed', 'invalid_response');
    return { url };
  }

  const err = payload as Partial<BillingErrorBody> | null;
  const code = typeof err?.error === 'string' && ROUTE_ERRORS.has(err.error) ? err.error : null;
  if (code === 'unauthorized' || res.status === 401) throw new StoodleyError('not_authenticated', 'not_authenticated');
  if (code === 'invalid_request') throw new StoodleyError('validation', 'invalid_request');
  if (code === 'already_subscribed' || res.status === 409) {
    throw new StoodleyError('already_subscribed', 'already_subscribed', { details: err?.store as BillingStore | undefined });
  }
  if (code === 'no_billing_customer') throw new StoodleyError('no_billing_customer', 'no_billing_customer');
  if (code === 'billing_unavailable' || res.status === 503) throw new StoodleyError('billing_unavailable', 'billing_unavailable');
  throw new StoodleyError('checkout_failed', code ?? `http_${res.status}`);
}

/**
 * POST /api/billing/checkout with the session's access token; returns the Stripe Checkout URL to open.
 * Throws StoodleyError('already_subscribed' | 'billing_unavailable' | 'not_authenticated' | 'checkout_failed').
 * For already_subscribed, `error.details` carries the store that holds the active subscription.
 */
export async function startCheckout(client: StoodleyClient, input: CheckoutRequest, opts: BillingRouteOptions): Promise<CheckoutResponse> {
  const body = parseInput(checkoutRequestSchema, input);
  return postBillingRoute(client, BILLING_ROUTES.checkout, body, opts);
}

/** POST /api/billing/portal; returns the Stripe Customer Portal URL. Throws StoodleyError('no_billing_customer' ...). */
export async function openBillingPortal(client: StoodleyClient, opts: BillingRouteOptions): Promise<PortalResponse> {
  return postBillingRoute(client, BILLING_ROUTES.portal, {}, opts);
}

/**
 * Subscription screen copy inputs: "Renews Jan 12, 2027" vs "You'll keep Pro until Jan 12, 2027".
 *   renews   Pro and auto-renewing
 *   ends     Pro until periodEnd, then not (canceled, or a non-renewing / open-ended promotional grant)
 *   grace    payment failed ("Fix payment"): grace_period (still Pro) or billing_issue (not Pro)
 *   expired  had a subscription that is over
 *   free     never subscribed
 */
export interface SubscriptionSummary {
  isPro: boolean;
  isTrial: boolean;
  /** 'renews' | 'ends' | 'grace' (fix payment) | 'expired' | 'free' */
  state: 'renews' | 'ends' | 'grace' | 'expired' | 'free';
  periodEnd: string | null;
  store: string | null;
}

/** Pure: derive the subscription screen state from an entitlement row (uses `now` for expiry). */
export function summarizeSubscription(entitlement: Entitlement, now: Date = new Date()): SubscriptionSummary {
  const { plan, status, current_period_end: periodEnd, store, will_renew: willRenew } = entitlement;
  const live = periodEnd === null ? store === 'promotional' : new Date(periodEnd).getTime() > now.getTime();
  const isPro = plan === 'pro' && PRO_STATUSES.includes(status as EntitlementStatus) && live;
  const base = { isPro, isTrial: isPro && entitlement.is_trial, periodEnd, store };

  if (isPro) {
    if (status === 'grace_period') return { ...base, state: 'grace' };
    if (status === 'canceled' || !willRenew) return { ...base, state: 'ends' };
    return { ...base, state: 'renews' };
  }
  if ((status === 'billing_issue' || status === 'grace_period') && store !== null) return { ...base, state: 'grace' };
  if (store !== null) return { ...base, state: 'expired' };
  return { ...base, state: 'free' };
}
