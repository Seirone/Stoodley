import type { StoodleyClient } from '../client';
import type { PlanLimit, Usage } from '../types';
import { unwrap, unwrapList } from './_util';

/**
 * Subscription usage queries (paywall, "Usage this month"). Owner: usage builder (D).
 * `hasQuota` moved to ../usage.ts (pure helpers, re-exported from the package root).
 */

/** get_usage(): effective plan, entitlement summary and per-metric usage (v2 adds remaining / resets_at / month_used). */
export async function getUsage(client: StoodleyClient): Promise<Usage> {
  return unwrap(await client.rpc('get_usage')) as unknown as Usage;
}

export async function listPlanLimits(client: StoodleyClient): Promise<PlanLimit[]> {
  return unwrapList(await client.from('plan_limits').select('*'));
}
