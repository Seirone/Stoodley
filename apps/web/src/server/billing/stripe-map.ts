import { billingPeriodForProduct, type EntitlementStatus, type SubscriptionSnapshot } from '@stoodley/core';
import type { StripeSubscriptionLike } from './stripe';

/** past_due keeps Pro for at most this long after the period started (docs/product-logic.md 3.3). */
export const BILLING_GRACE_DAYS = 7;
const DAY_MS = 86_400_000;

const seconds = (s: number) => new Date(s * 1000);

/**
 * Stripe subscription -> SubscriptionSnapshot (docs/product-logic.md 3.3). `now` is the snapshot's event_at:
 * the subscription is always freshly retrieved, so processing order does not matter.
 *
 * Deviation: a trialing subscription with auto-renew off is `canceled` (like `active`), so the screen can say
 * "You'll keep Pro until ..."; Pro access is identical.
 */
export function mapStripeSubscription(sub: StripeSubscriptionLike, now: Date): SubscriptionSnapshot {
  const item = sub.items.data[0];
  const price = item?.price ?? null;
  const itemEnd = item?.current_period_end != null ? seconds(item.current_period_end) : null;
  const itemStart = item?.current_period_start != null ? seconds(item.current_period_start) : null;
  const endedAt = sub.ended_at != null ? seconds(sub.ended_at) : now;
  const stopping = Boolean(sub.cancel_at_period_end) || sub.cancel_at != null;
  // Items should always carry the period; fall back so the NOT NULL period_end holds.
  const accessEnd = itemEnd ?? (sub.trial_end != null ? seconds(sub.trial_end) : null) ?? (sub.cancel_at != null ? seconds(sub.cancel_at) : now);

  let status: EntitlementStatus;
  let periodEnd: Date;
  switch (sub.status) {
    case 'trialing':
    case 'active':
      status = stopping ? 'canceled' : 'active';
      periodEnd = accessEnd;
      break;
    case 'past_due': {
      status = 'grace_period';
      const graceEnd = itemStart ? new Date(itemStart.getTime() + BILLING_GRACE_DAYS * DAY_MS) : accessEnd;
      periodEnd = new Date(Math.min(accessEnd.getTime(), graceEnd.getTime()));
      break;
    }
    case 'canceled':
    case 'incomplete_expired':
    case 'paused':
      status = 'expired';
      periodEnd = endedAt;
      break;
    default: // unpaid, incomplete and anything new
      status = 'billing_issue';
      periodEnd = accessEnd;
  }

  const interval = price?.recurring?.interval;
  const billingPeriod = interval === 'year' ? 'yearly' : interval === 'month' ? 'monthly' : billingPeriodForProduct(price?.id);

  return {
    provider: 'stripe',
    external_id: sub.id,
    store: 'stripe',
    product_id: price?.id ?? null,
    billing_period: billingPeriod,
    status,
    is_trial: sub.status === 'trialing',
    period_end: periodEnd.toISOString(),
    will_renew: (sub.status === 'trialing' || sub.status === 'active' || sub.status === 'past_due') && !stopping,
    environment: sub.livemode === false ? 'sandbox' : 'production',
    event_at: now.toISOString(),
  };
}
