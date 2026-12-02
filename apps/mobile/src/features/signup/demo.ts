import type { PlanLimit } from '@stoodley/core';

/** Demo plan_limits rows (mirror of docs/product-logic.md section 2.1). */
export const demoPlanLimits: PlanLimit[] = [
  { plan: 'free', metric: 'courses', limit_value: 2 },
  { plan: 'free', metric: 'uploads', limit_value: 5 },
  { plan: 'free', metric: 'lecture_seconds', limit_value: 1800 },
  { plan: 'free', metric: 'tutor_messages', limit_value: 10 },
  { plan: 'free', metric: 'generations', limit_value: 10 },
  { plan: 'free', metric: 'podcasts', limit_value: 0 },
  { plan: 'free', metric: 'written_tests', limit_value: 0 },
  { plan: 'pro', metric: 'courses', limit_value: null },
  { plan: 'pro', metric: 'uploads', limit_value: null },
  { plan: 'pro', metric: 'lecture_seconds', limit_value: null },
  { plan: 'pro', metric: 'tutor_messages', limit_value: null },
  { plan: 'pro', metric: 'generations', limit_value: null },
  { plan: 'pro', metric: 'podcasts', limit_value: null },
  { plan: 'pro', metric: 'written_tests', limit_value: null },
];
