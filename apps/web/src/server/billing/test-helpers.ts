import Stripe from 'stripe';
import type { SubscriptionSnapshot } from '@stoodley/core';
import { FakeSupabase } from '@stoodley/workers/testing';
import { BillingDb } from './db';
import type { StripeEventLike, StripeLike, StripeSubscriptionLike } from './stripe';

/** Test-only helpers (no network): an in-memory stand-in for the billing RPCs and a fake StripeLike. */

export const WEBHOOK_SECRET = 'whsec_test_secret_for_unit_tests';
export const USER = '11111111-1111-4111-8111-111111111111';
export const OTHER_USER = '22222222-2222-4222-8222-222222222222';

export interface EventRow {
  id: string;
  provider: string;
  type: string;
  userId: string | null;
  processed: boolean;
  attempts: number;
  error: string | null;
}

/** FakeSupabase with the billing RPCs emulated (idempotent events, last_event_at guard, unknown users). */
export class BillingFake {
  readonly sb = new FakeSupabase();
  readonly db = new BillingDb(this.sb.asClient());
  readonly events = new Map<string, EventRow>();
  readonly upserts: { userId: string; snapshot: SubscriptionSnapshot }[] = [];
  readonly transfers: { provider: string; from: string; to: string }[] = [];
  readonly links: { userId: string; customerId: string }[] = [];
  /** Make the next upsert fail with an unexpected error (simulates a transient DB outage). */
  failNextUpsert = false;

  constructor() {
    this.seedUser(USER);
    const { sb } = this;
    sb.onRpc('billing_begin_event', (a) => {
      const key = `${a.p_provider}|${a.p_event_id}`;
      const row = this.events.get(key);
      if (row?.processed) return false;
      if (row) {
        row.attempts += 1;
        row.error = null;
      } else {
        this.events.set(key, {
          id: String(a.p_event_id),
          provider: String(a.p_provider),
          type: String(a.p_type),
          userId: (a.p_user_id as string | undefined) ?? null,
          processed: false,
          attempts: 1,
          error: null,
        });
      }
      return true;
    });
    sb.onRpc('billing_finish_event', (a) => {
      const row = this.events.get(`${a.p_provider}|${a.p_event_id}`);
      if (!row) return null;
      row.processed = a.p_final !== false;
      row.error = (a.p_error as string | undefined) ?? null;
      row.userId = (a.p_user_id as string | undefined) ?? row.userId;
      return null;
    });
    sb.onRpc('billing_upsert_subscription', (a) => {
      if (this.failNextUpsert) {
        this.failNextUpsert = false;
        throw { message: 'connection reset', code: '08006' };
      }
      const userId = String(a.p_user_id);
      if (!sb.table('profiles').some((p) => p.id === userId)) throw { message: 'user_not_found', code: 'P0002' };
      const snapshot = a.p_sub as SubscriptionSnapshot;
      this.upserts.push({ userId, snapshot });
      const existing = sb.table('billing_subscriptions').find((r) => r.provider === snapshot.provider && r.external_id === snapshot.external_id);
      const row = {
        user_id: userId,
        provider: snapshot.provider,
        external_id: snapshot.external_id,
        store: snapshot.store,
        product_id: snapshot.product_id,
        billing_period: snapshot.billing_period,
        status: snapshot.status,
        is_trial: snapshot.is_trial,
        period_end: snapshot.period_end,
        will_renew: snapshot.will_renew,
        environment: snapshot.environment,
        last_event_at: snapshot.event_at,
      };
      if (!existing) sb.seed('billing_subscriptions', row);
      else if (String(existing.last_event_at) <= snapshot.event_at) Object.assign(existing, row);
      return null;
    });
    sb.onRpc('billing_link_stripe_customer', (a) => {
      const userId = String(a.p_user_id);
      const customerId = String(a.p_customer_id);
      if (!sb.table('profiles').some((p) => p.id === userId)) throw { message: 'user_not_found', code: 'P0002' };
      if (sb.table('entitlements').some((e) => e.stripe_customer_id === customerId && e.user_id !== userId)) {
        throw { message: 'customer_in_use', code: 'P0001' };
      }
      this.links.push({ userId, customerId });
      const ent = sb.table('entitlements').find((e) => e.user_id === userId);
      if (ent) ent.stripe_customer_id = customerId;
      else sb.seed('entitlements', { user_id: userId, plan: 'free', status: 'active', stripe_customer_id: customerId });
      return null;
    });
    sb.onRpc('billing_transfer_subscriptions', (a) => {
      this.transfers.push({ provider: String(a.p_provider), from: String(a.p_from_user), to: String(a.p_to_user) });
      return 1;
    });
  }

  seedUser(id: string, customerId?: string): void {
    this.sb.seed('profiles', { id });
    if (customerId) this.sb.seed('entitlements', { user_id: id, plan: 'free', status: 'active', stripe_customer_id: customerId });
  }

  event(provider: string, id: string): EventRow | undefined {
    return this.events.get(`${provider}|${id}`);
  }
}

/** The SDK's own offline signing / verification (no key is used for network calls). */
const sdk = new Stripe('sk_test_unit_tests_only');

export function signedStripeRequest(event: Record<string, unknown>, opts: { secret?: string; body?: string } = {}): Request {
  const payload = opts.body ?? JSON.stringify(event);
  const header = sdk.webhooks.generateTestHeaderString({ payload, secret: opts.secret ?? WEBHOOK_SECRET });
  return new Request('http://localhost/api/billing/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': header, 'content-type': 'application/json' }, body: payload });
}

export class FakeStripe implements StripeLike {
  readonly subs = new Map<string, StripeSubscriptionLike>();
  readonly charges_ = new Map<string, { customer: string | null }>();
  readonly cancelled: string[] = [];
  readonly retrieved: string[] = [];
  readonly customersCreated: { metadata: Record<string, string>; idempotencyKey?: string }[] = [];
  readonly sessions: { params: Record<string, unknown>; idempotencyKey?: string }[] = [];
  readonly portals: { customer: string; return_url: string }[] = [];
  /** Subscription ids Stripe reports as unknown. */
  missing = new Set<string>();
  /** Session url returned by checkout.sessions.create (null simulates a bad response). */
  sessionUrl: string | null = 'https://checkout.stripe.test/c/pay_1';

  customers = {
    create: async (params: { metadata: Record<string, string> }, options?: { idempotencyKey?: string }) => {
      this.customersCreated.push({ metadata: params.metadata, idempotencyKey: options?.idempotencyKey });
      return { id: `cus_new_${this.customersCreated.length}` };
    },
  };
  checkout = {
    sessions: {
      create: async (params: Record<string, unknown>, options?: { idempotencyKey?: string }) => {
        this.sessions.push({ params, idempotencyKey: options?.idempotencyKey });
        return { id: 'cs_test_1', url: this.sessionUrl };
      },
    },
  };
  billingPortal = {
    sessions: {
      create: async (params: { customer: string; return_url: string }) => {
        this.portals.push(params);
        return { url: 'https://billing.stripe.test/p/session_1' };
      },
    },
  };
  subscriptions = {
    retrieve: async (id: string) => {
      this.retrieved.push(id);
      const sub = this.subs.get(id);
      if (!sub || this.missing.has(id)) throw Object.assign(new Error('No such subscription'), { code: 'resource_missing', statusCode: 404 });
      return sub;
    },
    list: async (params: { customer: string }) => ({
      data: [...this.subs.values()].filter((s) => (typeof s.customer === 'string' ? s.customer : s.customer.id) === params.customer),
    }),
    cancel: async (id: string) => {
      this.cancelled.push(id);
      const sub = this.subs.get(id);
      if (!sub) throw Object.assign(new Error('No such subscription'), { code: 'resource_missing', statusCode: 404 });
      return sub;
    },
  };
  charges = {
    retrieve: async (id: string) => {
      const charge = this.charges_.get(id);
      if (!charge) throw Object.assign(new Error('No such charge'), { code: 'resource_missing', statusCode: 404 });
      return charge;
    },
  };
  webhooks = {
    constructEvent: (payload: string, header: string, secret: string): StripeEventLike => sdk.webhooks.constructEvent(payload, header, secret) as unknown as StripeEventLike,
  };
}

/** A Stripe subscription as returned by subscriptions.retrieve (API 2026-11-18: period on the item). */
export function stripeSub(over: Partial<StripeSubscriptionLike> & { periodStart?: number; periodEnd?: number; interval?: 'month' | 'year' } = {}): StripeSubscriptionLike {
  const nowSec = Math.floor(Date.now() / 1000);
  const { periodStart = nowSec - 86400, periodEnd = nowSec + 29 * 86400, interval = 'month', ...rest } = over;
  return {
    id: 'sub_1',
    status: 'active',
    customer: 'cus_1',
    metadata: { supabase_user_id: USER },
    cancel_at_period_end: false,
    cancel_at: null,
    ended_at: null,
    trial_end: null,
    livemode: true,
    items: { data: [{ price: { id: 'price_pro_m', recurring: { interval } }, current_period_start: periodStart, current_period_end: periodEnd }] },
    ...rest,
  };
}

export const stripeEvent = (id: string, type: string, object: Record<string, unknown>) => ({ id, object: 'event', type, data: { object } });
