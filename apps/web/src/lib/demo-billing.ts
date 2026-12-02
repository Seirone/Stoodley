import type { Entitlement } from '@stoodley/core';

import { DEMO_USER } from './demo';

/** Demo learner's entitlement: Pro yearly, renewing Jan 12, 2027. */
export const demoEntitlement: Entitlement = {
  user_id: DEMO_USER.id,
  plan: 'pro',
  billing_period: 'yearly',
  store: 'app_store',
  product_id: 'stoodley_pro_yearly',
  status: 'active',
  current_period_end: '2027-01-12T09:00:00.000Z',
  will_renew: true,
  stripe_customer_id: null,
  stripe_subscription_id: null,
  updated_at: '2026-11-01T09:00:00.000Z',
  is_trial: false,
};
