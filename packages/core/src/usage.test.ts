import { describe, expect, it } from 'vitest';
import { StoodleyError, toStoodleyError } from './errors';
import type { Usage, UsageMetric, UsageMetricStatus } from './types';
import {
  FEATURE_METRICS,
  canUse,
  formatLectureTime,
  hasQuota,
  monthUsed,
  quotaFromError,
  remaining,
  resetsAt,
  type Feature,
} from './usage';

type Spec = Partial<Record<UsageMetric, Partial<UsageMetricStatus> & { used: number; limit: number | null }>>;

const FREE: Spec = {
  courses: { used: 0, limit: 2 },
  uploads: { used: 0, limit: 5 },
  lecture_seconds: { used: 0, limit: 1800 },
  tutor_messages: { used: 0, limit: 10 },
  generations: { used: 0, limit: 10 },
  podcasts: { used: 0, limit: 0 },
  written_tests: { used: 0, limit: 0 },
};
const PERIOD: Record<UsageMetric, 'day' | 'month' | 'total'> = {
  courses: 'total',
  uploads: 'month',
  lecture_seconds: 'month',
  tutor_messages: 'day',
  generations: 'day',
  podcasts: 'month',
  written_tests: 'month',
};

function usage(plan: 'free' | 'pro', over: Spec = {}): Usage {
  const metrics = {} as Usage['metrics'];
  for (const metric of Object.keys(PERIOD) as UsageMetric[]) {
    const base = plan === 'pro' ? { used: 0, limit: null } : FREE[metric]!;
    metrics[metric] = { period: PERIOD[metric], ...base, ...over[metric] } as UsageMetricStatus;
  }
  return { plan, billing_period: null, store: null, status: null, current_period_end: null, will_renew: null, metrics };
}

describe('FEATURE_METRICS', () => {
  it('maps every gated action to the metrics the server charges', () => {
    expect(FEATURE_METRICS.create_course).toEqual(['courses']);
    expect(FEATURE_METRICS.upload).toEqual(['uploads']);
    expect(FEATURE_METRICS.record_lecture).toEqual(['lecture_seconds']);
    expect(FEATURE_METRICS.tutor_message).toEqual(['tutor_messages']);
    expect(FEATURE_METRICS.generate).toEqual(['generations']);
    expect(FEATURE_METRICS.podcast).toEqual(['generations', 'podcasts']);
    expect(FEATURE_METRICS.written_test).toEqual(['generations', 'written_tests']);
  });
});

describe('canUse', () => {
  it('allows every feature while there is headroom (except Pro-only ones on Free)', () => {
    const u = usage('free');
    for (const f of ['create_course', 'upload', 'record_lecture', 'tutor_message', 'generate'] as Feature[]) {
      expect(canUse(u, f)).toEqual({ allowed: true, blockedBy: null, proOnly: false });
    }
  });

  it('blocks at the limit and reports the metric', () => {
    expect(canUse(usage('free', { uploads: { used: 5, limit: 5 } }), 'upload')).toEqual({ allowed: false, blockedBy: 'uploads', proOnly: false });
    expect(canUse(usage('free', { courses: { used: 2, limit: 2 } }), 'create_course').blockedBy).toBe('courses');
    expect(canUse(usage('free', { tutor_messages: { used: 10, limit: 10 } }), 'tutor_message').allowed).toBe(false);
  });

  it('podcast and written_test are Pro-only on Free (limit 0 -> proOnly)', () => {
    expect(canUse(usage('free'), 'podcast')).toEqual({ allowed: false, blockedBy: 'podcasts', proOnly: true });
    expect(canUse(usage('free'), 'written_test')).toEqual({ allowed: false, blockedBy: 'written_tests', proOnly: true });
  });

  it('podcast checks generations first: out of generations is a plain quota block, not proOnly', () => {
    const u = usage('free', { generations: { used: 10, limit: 10 } });
    expect(canUse(u, 'podcast')).toEqual({ allowed: false, blockedBy: 'generations', proOnly: false });
    expect(canUse(u, 'generate').blockedBy).toBe('generations');
  });

  it('amount applies to the feature own metric only', () => {
    const u = usage('free', { lecture_seconds: { used: 1500, limit: 1800 } });
    expect(canUse(u, 'record_lecture', 300).allowed).toBe(true);
    expect(canUse(u, 'record_lecture', 301)).toEqual({ allowed: false, blockedBy: 'lecture_seconds', proOnly: false });
    expect(canUse(usage('pro'), 'podcast', 5).allowed).toBe(true);
  });

  it('Pro (limit null) is never blocked', () => {
    const u = usage('pro', { uploads: { used: 9999, limit: null }, generations: { used: 9999, limit: null } });
    for (const f of Object.keys(FEATURE_METRICS) as Feature[]) expect(canUse(u, f, 100000).allowed).toBe(true);
  });

  it('a metric missing from the payload is treated as unlimited (the server still enforces)', () => {
    const u = usage('free');
    delete (u.metrics as Partial<Usage['metrics']>).uploads;
    expect(canUse(u, 'upload').allowed).toBe(true);
  });
});

describe('hasQuota / remaining', () => {
  it('hasQuota respects the amount and unlimited', () => {
    const u = usage('free', { uploads: { used: 4, limit: 5 } });
    expect(hasQuota(u, 'uploads')).toBe(true);
    expect(hasQuota(u, 'uploads', 2)).toBe(false);
    expect(hasQuota(usage('pro'), 'uploads', 1e9)).toBe(true);
    expect(hasQuota(usage('free'), 'podcasts')).toBe(false);
  });

  it('remaining is limit - used, floored at 0, null when unlimited', () => {
    expect(remaining(usage('free', { uploads: { used: 2, limit: 5 } }), 'uploads')).toBe(3);
    expect(remaining(usage('free', { uploads: { used: 9, limit: 5 } }), 'uploads')).toBe(0);
    expect(remaining(usage('free'), 'podcasts')).toBe(0);
    expect(remaining(usage('pro'), 'uploads')).toBeNull();
  });
});

describe('quotaFromError', () => {
  const detail = { metric: 'uploads', limit: 5, used: 5, plan: 'free' };

  it('reads the paywall reason from an RPC quota_exceeded error', () => {
    const err = toStoodleyError({ message: 'quota_exceeded', code: 'P0001', details: JSON.stringify(detail), hint: 'upgrade' });
    expect(err.hint).toBe('upgrade');
    expect(quotaFromError(err)).toEqual(detail);
  });

  it('returns null for other errors, non-JSON details and non-errors', () => {
    expect(quotaFromError(toStoodleyError({ message: 'not_found' }))).toBeNull();
    expect(quotaFromError(toStoodleyError({ message: 'quota_exceeded', details: 'not json' }))).toBeNull();
    expect(quotaFromError(new Error('quota_exceeded'))).toBeNull();
    expect(quotaFromError(null)).toBeNull();
    expect(quotaFromError(new StoodleyError('quota_exceeded', 'x', { quota: detail }))).toEqual(detail);
  });
});

describe('v2 helpers', () => {
  it('monthUsed prefers month_used and falls back to used', () => {
    const u = usage('free', { tutor_messages: { used: 2, limit: 10, month_used: 214 }, uploads: { used: 3, limit: 5 } });
    expect(monthUsed(u, 'tutor_messages')).toBe(214);
    expect(monthUsed(u, 'uploads')).toBe(3);
  });

  it('resetsAt parses the reset time and is null for totals / v1 payloads', () => {
    const u = usage('free', {
      tutor_messages: { used: 0, limit: 10, resets_at: '2026-12-03T00:00:00+00:00' },
      courses: { used: 0, limit: 2, resets_at: null },
    });
    expect(resetsAt(u, 'tutor_messages')?.toISOString()).toBe('2026-12-03T00:00:00.000Z');
    expect(resetsAt(u, 'courses')).toBeNull();
    expect(resetsAt(u, 'uploads')).toBeNull();
  });
});

describe('formatLectureTime', () => {
  it('formats seconds as paywall copy', () => {
    expect(formatLectureTime(1800)).toBe('30 min');
    expect(formatLectureTime(45)).toBe('45 s');
    expect(formatLectureTime(0)).toBe('0 s');
    expect(formatLectureTime(3900)).toBe('1 h 5 min');
    expect(formatLectureTime(7200)).toBe('2 h');
    expect(formatLectureTime(-5)).toBe('0 s');
    expect(formatLectureTime(Number.NaN)).toBe('0 s');
  });
});
