import type { SubscriptionSnapshot } from '@stoodley/core';
import { BillingDb, BillingDbError, isUuid } from './db';
import { errName, json, methodNotAllowed } from './http';
import { customerId, listLiveSubscriptions, type StripeEventLike, type StripeLike, type StripeSubscriptionLike } from './stripe';
import { mapStripeSubscription } from './stripe-map';

export interface StripeWebhookDeps {
  stripe: StripeLike;
  db: BillingDb;
  webhookSecret: string;
  now?: () => Date;
}

/** Outcome of processing one event: `error` is recorded on the event row and acknowledged (retrying cannot help). */
interface Outcome {
  error?: string;
  userId?: string | null;
}

type Obj = Record<string, unknown>;
const asObj = (value: unknown): Obj => (value && typeof value === 'object' ? (value as Obj) : {});
const idOf = (value: unknown): string | null => (typeof value === 'string' ? value : typeof asObj(value).id === 'string' ? (asObj(value).id as string) : null);

function isNotFound(err: unknown): boolean {
  const e = asObj(err);
  return e.code === 'resource_missing' || e.statusCode === 404;
}

/**
 * POST /api/billing/stripe/webhook (docs/product-logic.md 3.3).
 * verify -> begin_event (duplicate -> 200) -> process -> finish_event(final) -> 200.
 * Unexpected errors: finish_event(final false, error) + 500 so Stripe retries.
 */
export async function handleStripeWebhook(request: Request, deps: StripeWebhookDeps): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed();

  const signature = request.headers.get('stripe-signature');
  if (!signature) return json(400, { error: 'invalid_signature' });
  const raw = await request.text(); // the signature covers the exact bytes: never re-serialise

  let event: StripeEventLike;
  try {
    event = deps.stripe.webhooks.constructEvent(raw, signature, deps.webhookSecret);
  } catch {
    return json(400, { error: 'invalid_signature' });
  }

  const { db } = deps;
  try {
    if (!(await db.beginEvent('stripe', event.id, event.type, event, null))) {
      return json(200, { ok: true, duplicate: true });
    }
  } catch (err) {
    console.error('stripe webhook: begin failed', event.type, errName(err));
    return json(500, { error: 'internal_error' });
  }

  try {
    const outcome = await processStripeEvent(event, deps);
    await db.finishEvent('stripe', event.id, { error: outcome.error ?? null, final: true, userId: outcome.userId });
    return json(200, { ok: true, ...(outcome.error ? { error: outcome.error } : {}) });
  } catch (err) {
    console.error('stripe webhook: processing failed', event.type, event.id, errName(err));
    try {
      await db.finishEvent('stripe', event.id, { error: `${errName(err)}: ${err instanceof BillingDbError ? err.message : 'failed'}`.slice(0, 200), final: false });
    } catch {
      /* the event stays unprocessed either way */
    }
    return json(500, { error: 'internal_error' });
  }
}

async function processStripeEvent(event: StripeEventLike, deps: StripeWebhookDeps): Promise<Outcome> {
  const object = asObj(event.data.object);
  switch (event.type) {
    case 'checkout.session.completed': {
      const subscriptionId = idOf(object.subscription);
      if (!subscriptionId) return {}; // not a subscription checkout
      const customer = customerId(object.customer as never);
      const reference = typeof object.client_reference_id === 'string' ? object.client_reference_id : null;
      if (customer && isUuid(reference)) {
        try {
          await deps.db.linkStripeCustomer(reference, customer);
        } catch (err) {
          if (err instanceof BillingDbError && err.is('user_not_found')) return { error: 'unknown_user' };
          if (err instanceof BillingDbError && err.is('customer_in_use')) return { error: 'customer_in_use' };
          throw err;
        }
      }
      const synced = await syncSubscription(subscriptionId, deps, isUuid(reference) ? reference : null);
      // A second checkout completed while another subscription is live: keep the new one, cancel the others.
      if (customer && !synced.error) {
        for (const other of await listLiveSubscriptions(deps.stripe, customer)) {
          if (other.id === subscriptionId) continue;
          try {
            await deps.stripe.subscriptions.cancel(other.id, { prorate: false });
          } catch (err) {
            if (!isNotFound(err)) throw err;
          }
        }
      }
      return synced;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed': {
      const id = typeof object.id === 'string' ? object.id : null;
      return id ? syncSubscription(id, deps, null) : { error: 'missing_subscription' };
    }
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      // API 2026-11-18: the subscription is on invoice.parent.subscription_details, not invoice.subscription.
      const details = asObj(asObj(object.parent).subscription_details);
      const id = idOf(details.subscription);
      return id ? syncSubscription(id, deps, null) : {}; // one-off invoice: nothing to sync
    }
    case 'charge.refunded': {
      const amount = typeof object.amount === 'number' ? object.amount : 0;
      const refunded = typeof object.amount_refunded === 'number' ? object.amount_refunded : 0;
      if (refunded < amount || amount <= 0) return {}; // partial refunds change nothing
      return revokeForCustomer(customerId(object.customer as never), deps);
    }
    case 'charge.dispute.created': {
      const chargeId = idOf(object.charge);
      if (!chargeId) return { error: 'missing_charge' };
      let customer: string | null;
      try {
        customer = customerId((await deps.stripe.charges.retrieve(chargeId)).customer);
      } catch (err) {
        if (isNotFound(err)) return { error: 'unknown_charge' };
        throw err;
      }
      return revokeForCustomer(customer, deps);
    }
    default:
      return {}; // recorded, acknowledged
  }
}

async function resolveUser(sub: StripeSubscriptionLike, deps: StripeWebhookDeps, hint: string | null): Promise<string | null> {
  const fromMetadata = sub.metadata?.supabase_user_id;
  if (isUuid(fromMetadata)) return fromMetadata;
  if (hint) return hint;
  const customer = customerId(sub.customer);
  return customer ? deps.db.userIdForStripeCustomer(customer) : null;
}

/** Re-fetch the subscription (never trust the event payload's state) and upsert its snapshot. */
async function syncSubscription(subscriptionId: string, deps: StripeWebhookDeps, userHint: string | null): Promise<Outcome> {
  let sub: StripeSubscriptionLike;
  try {
    sub = await deps.stripe.subscriptions.retrieve(subscriptionId);
  } catch (err) {
    if (isNotFound(err)) return { error: 'subscription_not_found' };
    throw err;
  }
  const userId = await resolveUser(sub, deps, userHint);
  if (!userId) return { error: 'unknown_customer' };
  const snapshot = mapStripeSubscription(sub, (deps.now ?? (() => new Date()))());
  try {
    await deps.db.upsertSubscription(userId, snapshot);
  } catch (err) {
    if (err instanceof BillingDbError && err.is('user_not_found')) return { error: 'unknown_user' };
    throw err;
  }
  return { userId };
}

/** Full refund or chargeback: cancel the learner's effective Stripe subscriptions now and mark them expired. */
async function revokeForCustomer(customer: string | null, deps: StripeWebhookDeps): Promise<Outcome> {
  if (!customer) return { error: 'unknown_customer' };
  const userId = await deps.db.userIdForStripeCustomer(customer);
  if (!userId) return { error: 'unknown_customer' };
  const now = (deps.now ?? (() => new Date()))();
  for (const row of await deps.db.listEffectiveSubscriptions(userId, 'stripe', now)) {
    try {
      await deps.stripe.subscriptions.cancel(row.external_id, { prorate: false });
    } catch (err) {
      if (!isNotFound(err)) throw err; // already gone at Stripe: still mark it expired here
    }
    const snapshot: SubscriptionSnapshot = {
      provider: 'stripe',
      external_id: row.external_id,
      store: 'stripe',
      product_id: row.product_id,
      billing_period: row.billing_period,
      status: 'expired',
      is_trial: false,
      period_end: now.toISOString(),
      will_renew: false,
      environment: row.environment === 'sandbox' ? 'sandbox' : 'production',
      event_at: now.toISOString(),
    };
    await deps.db.upsertSubscription(userId, snapshot);
  }
  return { userId };
}
