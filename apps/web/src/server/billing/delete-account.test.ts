import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleDeleteAccount } from './delete-account';
import { BillingFake, FakeStripe, USER, stripeSub } from './test-helpers';

const JWT = 'good.jwt.token';
let fake: BillingFake;
let stripe: FakeStripe;
let deleted: string[];

const run = (auth: string | null = `Bearer ${JWT}`, method = 'POST') =>
  handleDeleteAccount(new Request('http://localhost/api/account/delete', { method, headers: auth ? { authorization: auth } : {} }), {
    userClientFor: () => fake.sb.asClient(),
    stripe,
    deleteUser: async (id) => {
      deleted.push(id);
    },
  });

beforeEach(() => {
  fake = new BillingFake();
  stripe = new FakeStripe();
  deleted = [];
  fake.sb.tokens.set(JWT, { sub: USER, role: 'authenticated' });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('delete account', () => {
  it('requires POST and a valid session', async () => {
    expect((await run(null)).status).toBe(401);
    expect((await run(`Bearer bad`)).status).toBe(401);
    expect((await run(undefined, 'GET')).status).toBe(405);
    expect(deleted).toEqual([]);
  });

  it('cancels live Stripe subscriptions, then deletes the user', async () => {
    fake.seedUser(USER, 'cus_1');
    stripe.subs.set('sub_a', stripeSub({ id: 'sub_a', customer: 'cus_1', status: 'active' }));
    stripe.subs.set('sub_b', stripeSub({ id: 'sub_b', customer: 'cus_1', status: 'past_due' }));
    stripe.subs.set('sub_c', stripeSub({ id: 'sub_c', customer: 'cus_1', status: 'canceled' }));
    const res = await run();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true, store_subscription: false });
    expect(stripe.cancelled.sort()).toEqual(['sub_a', 'sub_b']);
    expect(deleted).toEqual([USER]);
  });

  it('deletes a learner without a Stripe customer', async () => {
    expect((await run()).status).toBe(200);
    expect(deleted).toEqual([USER]);
  });

  it('keeps the account when Stripe fails (so the learner can retry)', async () => {
    fake.seedUser(USER, 'cus_1');
    stripe.subs.set('sub_a', stripeSub({ id: 'sub_a', customer: 'cus_1', status: 'active' }));
    stripe.subscriptions.cancel = async () => {
      throw new Error('stripe down');
    };
    expect((await run()).status).toBe(502);
    expect(deleted).toEqual([]);
  });
});
