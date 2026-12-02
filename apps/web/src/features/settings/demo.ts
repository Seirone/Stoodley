import type { Usage } from '@stoodley/core';

export const demoUsage: Usage = {
  plan: 'pro',
  billing_period: 'yearly',
  store: 'app_store',
  status: 'active',
  current_period_end: '2027-01-12T09:00:00.000Z',
  will_renew: true,
  is_trial: false,
  metrics: {
    courses: { used: 4, limit: null, period: 'total' },
    uploads: { used: 3, limit: null, period: 'month', month_used: 38 },
    lecture_seconds: { used: 22320, limit: null, period: 'month', month_used: 22320 },
    tutor_messages: { used: 12, limit: null, period: 'day', month_used: 214 },
    podcasts: { used: 1, limit: null, period: 'month', month_used: 9 },
    written_tests: { used: 2, limit: null, period: 'month', month_used: 2 },
    generations: { used: 5, limit: null, period: 'day', month_used: 40 },
  },
};
