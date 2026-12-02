import { EnvError, createAdminClient, createUserClient, readEnv } from '@stoodley/workers/lib';
import { billingError } from './http';
import { BillingDb } from './db';
import type { BillingConfig, CheckoutDeps } from './checkout';
import type { PortalDeps } from './portal';
import type { RevenueCatWebhookDeps } from './revenuecat-webhook';
import { createStripe } from './stripe';
import type { StripeWebhookDeps } from './stripe-webhook';

/**
 * Real dependencies for the route handlers. Every factory reads env lazily and throws EnvError when a key is
 * missing; the routes translate that to 503 billing_unavailable (see withBillingDeps).
 */
export function billingConfig(): BillingConfig {
  const env = readEnv(['STRIPE_PRICE_PRO_MONTHLY', 'STRIPE_PRICE_PRO_YEARLY', 'STRIPE_TRIAL_DAYS', 'APP_URL']);
  return { priceMonthly: env.STRIPE_PRICE_PRO_MONTHLY, priceYearly: env.STRIPE_PRICE_PRO_YEARLY, trialDays: env.STRIPE_TRIAL_DAYS, appUrl: env.APP_URL };
}

export function checkoutDeps(): CheckoutDeps {
  return {
    userClientFor: (jwt) => createUserClient(jwt),
    db: new BillingDb(createAdminClient()),
    stripe: createStripe(),
    config: billingConfig(),
  };
}

export function portalDeps(): PortalDeps {
  return { userClientFor: (jwt) => createUserClient(jwt), stripe: createStripe(), config: { appUrl: readEnv(['APP_URL']).APP_URL } };
}

export function stripeWebhookDeps(): StripeWebhookDeps {
  const { STRIPE_WEBHOOK_SECRET } = readEnv(['STRIPE_WEBHOOK_SECRET']);
  return { stripe: createStripe(), db: new BillingDb(createAdminClient()), webhookSecret: STRIPE_WEBHOOK_SECRET };
}

export function revenueCatWebhookDeps(): RevenueCatWebhookDeps {
  const { REVENUECAT_WEBHOOK_SECRET } = readEnv(['REVENUECAT_WEBHOOK_SECRET']);
  return { db: new BillingDb(createAdminClient()), secret: REVENUECAT_WEBHOOK_SECRET };
}

/** Build deps (503 billing_unavailable when env is missing), then run the handler. */
export async function withBillingDeps<D>(factory: () => D, run: (deps: D) => Promise<Response>): Promise<Response> {
  let deps: D;
  try {
    deps = factory();
  } catch (err) {
    if (err instanceof EnvError) return billingError(503, 'billing_unavailable');
    throw err;
  }
  return run(deps);
}
