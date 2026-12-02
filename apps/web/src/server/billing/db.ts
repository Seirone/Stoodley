import type { AdminClient } from '@stoodley/workers/lib';
import type { BillingProvider, EntitlementStatus, SubscriptionSnapshot } from '@stoodley/core';

/** Error from a billing RPC / query. `message` is the raised exception name (e.g. 'user_not_found'). */
export class BillingDbError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'BillingDbError';
  }
  is(name: string): boolean {
    return this.message.includes(name);
  }
}

interface PgErrorLike {
  message: string;
  code?: string;
}
const fail = (error: PgErrorLike): never => {
  throw new BillingDbError(error.message, error.code);
};

export interface StoredSubscription {
  id: string;
  user_id: string;
  provider: string;
  external_id: string;
  store: string;
  product_id: string | null;
  billing_period: 'monthly' | 'yearly' | null;
  status: EntitlementStatus;
  period_end: string | null;
  environment: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

/**
 * Typed wrappers over the service-role billing RPCs (supabase/migrations/20261203000100_billing.sql) and the few
 * lookups the webhooks need. Always service role: these RPCs are not executable by learners.
 */
export class BillingDb {
  constructor(private readonly admin: AdminClient) {}

  /** true: process the event; false: duplicate of an event that was already processed. */
  async beginEvent(provider: 'stripe' | 'revenuecat', eventId: string, type: string, payload: unknown, userId?: string | null): Promise<boolean> {
    const { data, error } = await this.admin.rpc('billing_begin_event', {
      p_provider: provider,
      p_event_id: eventId,
      p_type: type,
      p_payload: payload as never,
      ...(userId ? { p_user_id: userId } : {}),
    });
    if (error) fail(error);
    return data === true;
  }

  /** p_final = false keeps the event re-processable (the route answers 5xx and the provider retries). */
  async finishEvent(provider: 'stripe' | 'revenuecat', eventId: string, opts: { error?: string | null; final: boolean; userId?: string | null }): Promise<void> {
    const { error } = await this.admin.rpc('billing_finish_event', {
      p_provider: provider,
      p_event_id: eventId,
      p_final: opts.final,
      ...(opts.error ? { p_error: opts.error } : {}),
      ...(opts.userId ? { p_user_id: opts.userId } : {}),
    });
    if (error) fail(error);
  }

  async upsertSubscription(userId: string, snapshot: SubscriptionSnapshot): Promise<void> {
    const { error } = await this.admin.rpc('billing_upsert_subscription', { p_user_id: userId, p_sub: snapshot as never });
    if (error) fail(error);
  }

  async linkStripeCustomer(userId: string, customerId: string): Promise<void> {
    const { error } = await this.admin.rpc('billing_link_stripe_customer', { p_user_id: userId, p_customer_id: customerId });
    if (error) fail(error);
  }

  async transferSubscriptions(provider: BillingProvider, fromUser: string, toUser: string): Promise<number> {
    const { data, error } = await this.admin.rpc('billing_transfer_subscriptions', { p_provider: provider, p_from_user: fromUser, p_to_user: toUser });
    if (error) fail(error);
    return typeof data === 'number' ? data : 0;
  }

  /** True when the id belongs to an existing user (every auth user has a profile row). */
  async userExists(userId: string): Promise<boolean> {
    if (!isUuid(userId)) return false;
    const { data, error } = await this.admin.from('profiles').select('id').eq('id', userId).maybeSingle();
    if (error) fail(error);
    return data !== null;
  }

  async userIdForStripeCustomer(customerId: string): Promise<string | null> {
    const { data, error } = await this.admin.from('entitlements').select('user_id').eq('stripe_customer_id', customerId).maybeSingle();
    if (error) fail(error);
    return data?.user_id ?? null;
  }

  async getSubscription(provider: BillingProvider, externalId: string): Promise<StoredSubscription | null> {
    const { data, error } = await this.admin
      .from('billing_subscriptions')
      .select('id, user_id, provider, external_id, store, product_id, billing_period, status, period_end, environment')
      .eq('provider', provider)
      .eq('external_id', externalId)
      .maybeSingle();
    if (error) fail(error);
    return (data as StoredSubscription | null) ?? null;
  }

  /** The user's store subscriptions that currently grant Pro (same rule as private.subscription_is_effective). */
  async listEffectiveSubscriptions(userId: string, provider: BillingProvider, now: Date): Promise<StoredSubscription[]> {
    const { data, error } = await this.admin
      .from('billing_subscriptions')
      .select('id, user_id, provider, external_id, store, product_id, billing_period, status, period_end, environment')
      .eq('user_id', userId)
      .eq('provider', provider)
      .in('status', ['active', 'grace_period', 'canceled'])
      .gt('period_end', now.toISOString());
    if (error) fail(error);
    return (data ?? []) as StoredSubscription[];
  }
}
