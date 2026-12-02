import Stripe from 'stripe';
import { readEnv } from '@stoodley/workers/lib';

/** Minimal views of the Stripe objects the billing code reads (API version 2026-11-18.endive). */
export interface StripePriceLike {
  id: string;
  recurring?: { interval?: string | null } | null;
}
export interface StripeSubscriptionItemLike {
  price?: StripePriceLike | null;
  /** Seconds. In this API version the billing period lives on the item, not on the subscription. */
  current_period_start?: number | null;
  current_period_end?: number | null;
}
export interface StripeSubscriptionLike {
  id: string;
  status: string;
  customer: string | { id: string };
  metadata?: Record<string, string> | null;
  cancel_at_period_end?: boolean | null;
  cancel_at?: number | null;
  ended_at?: number | null;
  trial_end?: number | null;
  livemode?: boolean;
  items: { data: StripeSubscriptionItemLike[] };
}
export interface StripeEventLike {
  id: string;
  type: string;
  data: { object: unknown };
}

/** The narrow slice of the Stripe SDK that billing uses, so tests can inject a fake. */
export interface StripeLike {
  customers: {
    create(params: { metadata: Record<string, string>; email?: string }, options?: { idempotencyKey?: string }): Promise<{ id: string }>;
  };
  checkout: {
    sessions: {
      create(params: Record<string, unknown>, options?: { idempotencyKey?: string }): Promise<{ id: string; url: string | null }>;
    };
  };
  billingPortal: {
    sessions: { create(params: { customer: string; return_url: string }): Promise<{ url: string }> };
  };
  subscriptions: {
    retrieve(id: string): Promise<StripeSubscriptionLike>;
    cancel(id: string, params?: { prorate?: boolean }): Promise<StripeSubscriptionLike>;
    list(params: { customer: string; status?: string; limit?: number }): Promise<{ data: StripeSubscriptionLike[] }>;
  };
  charges: {
    retrieve(id: string): Promise<{ customer: string | { id: string } | null }>;
  };
  webhooks: {
    /** Throws when the signature does not verify. `payload` must be the raw request body. */
    constructEvent(payload: string, header: string, secret: string): StripeEventLike;
  };
}

/** Real client. Uses the SDK's pinned API version; the secret key is read lazily (EnvError when missing). */
export function createStripe(apiKey: string = readEnv(['STRIPE_SECRET_KEY']).STRIPE_SECRET_KEY): StripeLike {
  return new Stripe(apiKey, { maxNetworkRetries: 2 }) as unknown as StripeLike;
}

export const customerId = (customer: string | { id: string } | null | undefined): string | null =>
  typeof customer === 'string' ? customer : (customer?.id ?? null);

/** Stripe statuses that still bill (or may still collect) the customer. */
export const LIVE_STRIPE_STATUSES = ['trialing', 'active', 'past_due', 'unpaid', 'incomplete'] as const;

/** Every subscription of the customer that is not finished at Stripe. */
export async function listLiveSubscriptions(stripe: StripeLike, customer: string): Promise<StripeSubscriptionLike[]> {
  const res = await stripe.subscriptions.list({ customer, status: 'all', limit: 20 });
  return res.data.filter((s) => (LIVE_STRIPE_STATUSES as readonly string[]).includes(s.status));
}
