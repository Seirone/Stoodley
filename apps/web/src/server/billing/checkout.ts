import {
  PRO_STATUSES,
  checkoutRequestSchema,
  type BillingStore,
  type CheckoutResponse,
  type EntitlementStatus,
} from '@stoodley/core';
import { bearerToken, getUserIdFromJwt, type UserClient } from '@stoodley/workers/lib';
import { BillingDb, BillingDbError } from './db';
import { EnvError, billingError, errName, json, methodNotAllowed } from './http';
import { listLiveSubscriptions, type StripeLike } from './stripe';

export interface BillingConfig {
  priceMonthly: string;
  priceYearly: string;
  /** Free-trial days for first-time subscribers; 0 / undefined = no trial. */
  trialDays?: number;
  appUrl: string;
}

export interface CheckoutDeps {
  userClientFor(jwt: string): UserClient;
  db: BillingDb;
  stripe: StripeLike;
  config: BillingConfig;
  now?: () => Date;
}

export const subscriptionPageUrl = (appUrl: string, query = ''): string => `${appUrl.replace(/\/+$/, '')}/settings/subscription${query}`;

interface EntitlementView {
  plan: string;
  status: string;
  store: string | null;
  current_period_end: string | null;
  stripe_customer_id: string | null;
}

/** Same rule as private.subscription_is_effective, applied to the entitlement row. */
function effectivelyPro(e: EntitlementView | null, now: Date): boolean {
  if (!e || e.plan !== 'pro' || !PRO_STATUSES.includes(e.status as EntitlementStatus)) return false;
  return e.current_period_end === null ? e.store === 'promotional' : new Date(e.current_period_end).getTime() > now.getTime();
}

/**
 * POST /api/billing/checkout { period } -> { url } (docs/product-logic.md 3.3).
 * Bearer auth. 409 already_subscribed while Pro is active from any store; 503 billing_unavailable without env.
 */
export async function handleCheckout(request: Request, deps: CheckoutDeps): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed();
  const jwt = bearerToken(request.headers.get('authorization'));
  if (!jwt) return billingError(401, 'unauthorized');

  try {
    const userClient = deps.userClientFor(jwt);
    const userId = await getUserIdFromJwt(userClient, jwt);
    if (!userId) return billingError(401, 'unauthorized');

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return billingError(400, 'invalid_request');
    }
    const parsed = checkoutRequestSchema.safeParse(body);
    if (!parsed.success) return billingError(400, 'invalid_request');
    const { period } = parsed.data;

    const now = (deps.now ?? (() => new Date()))();
    const { data: ent, error: entError } = await userClient
      .from('entitlements')
      .select('plan, status, store, current_period_end, stripe_customer_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (entError) return billingError(502, 'checkout_failed');

    // The effective plan (get_usage) is the source of truth for quotas; the entitlement row names the store.
    let pro = effectivelyPro(ent, now);
    if (!pro) {
      const usage = await userClient.rpc('get_usage');
      if (!usage.error && (usage.data as { plan?: string } | null)?.plan === 'pro') pro = true;
    }
    if (pro) return billingError(409, 'already_subscribed', { store: (ent?.store ?? 'stripe') as BillingStore });

    // Trial only for a learner who never had a subscription anywhere.
    const { data: existing, error: subsError } = await userClient.from('billing_subscriptions').select('id').limit(1);
    if (subsError) return billingError(502, 'checkout_failed');
    const trialDays = existing && existing.length > 0 ? 0 : (deps.config.trialDays ?? 0);

    let customer = ent?.stripe_customer_id ?? null;
    if (!customer) {
      const created = await deps.stripe.customers.create({ metadata: { supabase_user_id: userId } }, { idempotencyKey: `customer:${userId}` });
      customer = created.id;
      await deps.db.linkStripeCustomer(userId, customer);
    }

    // Never a second Stripe subscription: any live one at Stripe (even unpaid / past the grace window) goes to the portal.
    if ((await listLiveSubscriptions(deps.stripe, customer)).length > 0) {
      return billingError(409, 'already_subscribed', { store: 'stripe' });
    }

    const minuteBucket = Math.floor(now.getTime() / 60_000);
    const session = await deps.stripe.checkout.sessions.create(
      {
        mode: 'subscription',
        line_items: [{ price: period === 'yearly' ? deps.config.priceYearly : deps.config.priceMonthly, quantity: 1 }],
        customer,
        client_reference_id: userId,
        subscription_data: {
          metadata: { supabase_user_id: userId },
          ...(trialDays > 0 ? { trial_period_days: trialDays } : {}),
        },
        allow_promotion_codes: true,
        expires_at: Math.floor(now.getTime() / 1000) + 31 * 60,   // a stale session cannot be completed later
        success_url: subscriptionPageUrl(deps.config.appUrl, '?checkout=success'),
        cancel_url: subscriptionPageUrl(deps.config.appUrl, '?checkout=canceled'),
      },
      { idempotencyKey: `checkout:${userId}:${period}:${minuteBucket}` },
    );
    if (!session.url) return billingError(502, 'checkout_failed');
    const out: CheckoutResponse = { url: session.url };
    return json(200, out);
  } catch (err) {
    if (err instanceof EnvError) return billingError(503, 'billing_unavailable');
    console.error('checkout failed', errName(err), err instanceof BillingDbError ? err.message : '');
    return billingError(502, 'checkout_failed');
  }
}
