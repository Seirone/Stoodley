import { isStoodleyError, type QuotaDetails } from './errors';
import type { Usage, UsageMetric } from './types';

/**
 * Paywall helpers (docs/product-logic.md section 2). Pure functions over `get_usage()`; the server is the only
 * enforcer (quota_exceeded from the RPCs). Owner: usage builder (D). Signatures are frozen.
 */

/** Gated actions in the apps -> the metrics they consume (all must have headroom). */
export const FEATURE_METRICS = {
  create_course: ['courses'],
  upload: ['uploads'],
  record_lecture: ['lecture_seconds'],
  tutor_message: ['tutor_messages'],
  generate: ['generations'],
  podcast: ['generations', 'podcasts'],
  written_test: ['generations', 'written_tests'],
} as const satisfies Record<string, readonly UsageMetric[]>;
export type Feature = keyof typeof FEATURE_METRICS;

export interface FeatureCheck {
  allowed: boolean;
  /** The first metric without headroom (drives the paywall copy), or null when allowed. */
  blockedBy: UsageMetric | null;
  /** The blocking metric is not in the plan at all (limit 0: "Podcasts & written tests: Pro"). */
  proOnly: boolean;
}

/**
 * Can the learner start `feature` now? `amount` applies to the feature's own metric (e.g. seconds for
 * record_lecture); other metrics are checked for 1. Unknown metrics or limit null = unlimited.
 */
export function canUse(usage: Usage, feature: Feature, amount = 1): FeatureCheck {
  const metrics = FEATURE_METRICS[feature] as readonly UsageMetric[];
  const own = metrics[metrics.length - 1];
  for (const metric of metrics) {
    const m = usage.metrics[metric];
    if (!m || m.limit === null) continue;
    const need = metric === own ? amount : 1;
    if (m.used + need > m.limit) return { allowed: false, blockedBy: metric, proOnly: m.limit === 0 };
  }
  return { allowed: true, blockedBy: null, proOnly: false };
}

/** True when `metric` has headroom for `amount` more. limit null = unlimited. Server still enforces. */
export function hasQuota(usage: Usage, metric: UsageMetric, amount = 1): boolean {
  const m = usage.metrics[metric];
  if (!m || m.limit === null) return true;
  return m.used + amount <= m.limit;
}

/** Remaining units in the current period (null = unlimited). */
export function remaining(usage: Usage, metric: UsageMetric): number | null {
  const m = usage.metrics[metric];
  if (!m || m.limit === null) return null;
  return Math.max(0, m.limit - m.used);
}

/** The paywall reason from a failed call (StoodleyError with code 'quota_exceeded'), else null. */
export function quotaFromError(err: unknown): QuotaDetails | null {
  if (!isStoodleyError(err) || err.code !== 'quota_exceeded') return null;
  return err.quota ?? null;
}

/** "Usage this month" value for the subscription screen (get_usage v2 `month_used`; falls back to `used`). */
export function monthUsed(usage: Usage, metric: UsageMetric): number {
  const m = usage.metrics[metric];
  return m ? (m.month_used ?? m.used) : 0;
}

/** When the metric's quota period resets (UTC), or null for totals / unknown (get_usage v2 `resets_at`). */
export function resetsAt(usage: Usage, metric: UsageMetric): Date | null {
  const at = usage.metrics[metric]?.resets_at;
  return at ? new Date(at) : null;
}

/**
 * Lecture recording seconds as paywall copy: "30 min", "1 h 5 min", "45 s". Rounds to whole minutes from one
 * minute up; negative / non-finite input counts as 0.
 */
export function formatLectureTime(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  if (s < 60) return `${s} s`;
  const minutes = Math.round(s / 60);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${h} h` : `${h} h ${rest} min`;
}
