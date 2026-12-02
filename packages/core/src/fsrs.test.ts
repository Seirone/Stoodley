import { describe, expect, it } from 'vitest';
import type { StoodleyClient } from './client';
import { formatInterval, previewIntervals, scheduleReview, type ReviewRating } from './fsrs';
import { reviewCard } from './queries/flashcards';
import type { Flashcard } from './types';

const NOW = new Date('2026-12-02T10:00:00.000Z');

function card(over: Partial<Flashcard> = {}): Flashcard {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    user_id: '22222222-2222-4222-8222-222222222222',
    study_set_id: '33333333-3333-4333-8333-333333333333',
    topic_id: null,
    position: 0,
    front: 'Q',
    back: 'A',
    explanation: null,
    memory_tip: null,
    due: NOW.toISOString(),
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    learning_steps: 0,
    reps: 0,
    lapses: 0,
    state: 0,
    last_review: null,
    created_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
    ...over,
  };
}

/** Apply a scheduled review to a stored card, as record_card_review does. */
async function applyReview(c: Flashcard, rating: ReviewRating, at: Date): Promise<Flashcard> {
  const { next } = await scheduleReview(c, rating, at);
  return { ...c, ...next, last_review: next.last_review ?? null };
}

describe('scheduleReview', () => {
  it('maps a new card to learning after Good, with JSON-ready fields', async () => {
    const { next, log } = await scheduleReview(card(), 3, NOW);
    expect(next.state).toBe(1);
    expect(next.reps).toBe(1);
    expect(next.lapses).toBe(0);
    expect(next.elapsed_days).toBe(0);
    expect(next.due).toBe('2026-12-02T10:10:00.000Z');
    expect(next.last_review).toBe(NOW.toISOString());
    expect(next.stability).toBeGreaterThan(0);
    expect(next.difficulty).toBeGreaterThanOrEqual(1);
    expect(next.difficulty).toBeLessThanOrEqual(10);
    // the log is the PRE-review state
    expect(log).toMatchObject({ rating: 3, state: 0, review: NOW.toISOString(), elapsed_days: 0, last_elapsed_days: 0 });
    expect(JSON.parse(JSON.stringify({ next, log }))).toEqual({ next, log });
  });

  it('round trips through the stored columns: new -> learning -> review', async () => {
    let c = await applyReview(card(), 3, NOW);
    expect(c.state).toBe(1);
    c = await applyReview(c, 3, new Date(c.due));
    expect(c.state).toBe(2);
    expect(c.reps).toBe(2);
    expect(c.scheduled_days).toBeGreaterThanOrEqual(1);
    expect(new Date(c.due).getTime()).toBeGreaterThan(new Date(c.last_review!).getTime());
  });

  it('Again on a review card adds a lapse and relearns', async () => {
    let c = await applyReview(card(), 3, NOW);
    c = await applyReview(c, 3, new Date(c.due));
    c = await applyReview(c, 3, new Date(c.due));
    expect(c.state).toBe(2);
    const before = c.lapses;
    const { next, log } = await scheduleReview(c, 1, new Date(c.due));
    expect(next.lapses).toBe(before + 1);
    expect(next.state).toBe(3);
    expect(log.state).toBe(2);
    expect(next.reps).toBe(c.reps + 1);
  });

  it('only Again lapses, and stays inside the server bounds', async () => {
    let c = await applyReview(card(), 3, NOW);
    c = await applyReview(c, 3, new Date(c.due));
    for (const rating of [2, 3, 4] as ReviewRating[]) {
      const { next } = await scheduleReview(c, rating, new Date(c.due));
      expect(next.lapses).toBe(c.lapses);
      expect(next.scheduled_days).toBeLessThanOrEqual(365);
      expect(next.stability).toBeGreaterThan(0.001);
      expect(next.stability).toBeLessThan(36500);
    }
  });

  it('is deterministic (fuzz off)', async () => {
    const c = await applyReview(card(), 3, NOW);
    const a = await scheduleReview(c, 3, new Date(c.due));
    const b = await scheduleReview(c, 3, new Date(c.due));
    expect(a).toEqual(b);
  });

  it('caps the interval at 365 days', async () => {
    const c = card({ state: 2, stability: 5000, difficulty: 3, reps: 20, lapses: 0, scheduled_days: 300, last_review: '2026-01-01T00:00:00.000Z', due: NOW.toISOString() });
    const { next } = await scheduleReview(c, 4, NOW);
    expect(next.scheduled_days).toBeLessThanOrEqual(365);
  });

  it('rejects an invalid rating', async () => {
    await expect(scheduleReview(card(), 0 as ReviewRating, NOW)).rejects.toThrow(/rating/);
  });
});

describe('previewIntervals', () => {
  it('orders Again < Hard < Good < Easy for a new card', async () => {
    const p = await previewIntervals(card(), NOW);
    const due = ([1, 2, 3, 4] as const).map((r) => new Date(p[r].due).getTime());
    expect(due[0]).toBeLessThan(due[1]!);
    expect(due[1]!).toBeLessThan(due[2]!);
    expect(due[2]!).toBeLessThan(due[3]!);
    expect(p[1].label).toBe('1m');
    expect(p[3].label).toBe('10m');
    expect(p[4].label).toBe('8d');
  });

  it('orders the intervals for a review card', async () => {
    let c = await applyReview(card(), 3, NOW);
    c = await applyReview(c, 3, new Date(c.due));
    const p = await previewIntervals(c, new Date(c.due));
    const due = ([1, 2, 3, 4] as const).map((r) => new Date(p[r].due).getTime());
    expect(due[0]).toBeLessThan(due[1]!);
    expect(due[1]!).toBeLessThanOrEqual(due[2]!);
    expect(due[2]!).toBeLessThan(due[3]!);
  });
});

describe('formatInterval', () => {
  const m = 60_000;
  it.each([
    [0, '<1m'],
    [59_000, '<1m'],
    [m, '1m'],
    [10 * m, '10m'],
    [59 * m, '59m'],
    [60 * m, '1h'],
    [5 * 60 * m, '5h'],
    [24 * 60 * m, '1d'],
    [3 * 24 * 60 * m, '3d'],
    [29 * 24 * 60 * m, '29d'],
    [60 * 24 * 60 * m, '2mo'],
    [330 * 24 * 60 * m, '11mo'],
    [365 * 24 * 60 * m, '1y'],
    [Number.NaN, '<1m'],
  ])('%s ms -> %s', (ms, label) => {
    expect(formatInterval(ms)).toBe(label);
  });
});

describe('reviewCard', () => {
  /** A stub client: rpc returns the given result, from('flashcards') returns the stored row. */
  function stubClient(rpcResult: { data: unknown; error: unknown }, stored: Flashcard) {
    const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
    const client = {
      rpc: async (name: string, args: Record<string, unknown>) => {
        rpcCalls.push({ name, args });
        return rpcResult;
      },
      from: () => ({
        select: () => ({ eq: () => ({ single: async () => ({ data: stored, error: null }) }) }),
      }),
    } as unknown as StoodleyClient;
    return { client, rpcCalls };
  }

  it('success: schedules, records and returns the updated card', async () => {
    const c = card();
    const updated = card({ state: 1, reps: 1 });
    const { client, rpcCalls } = stubClient({ data: updated, error: null }, c);
    const res = await reviewCard(client, c, 3, { durationMs: 1200, now: NOW });
    expect(res).toEqual({ stale: false, card: updated });
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0]!.name).toBe('record_card_review');
    expect(rpcCalls[0]!.args).toMatchObject({ p_card_id: c.id, p_duration_ms: 1200 });
    expect((rpcCalls[0]!.args.p_log as { rating: number }).rating).toBe(3);
    expect((rpcCalls[0]!.args.p_next as { reps: number }).reps).toBe(1);
  });

  it('invalid_review: re-reads the card and returns stale', async () => {
    const c = card();
    const fresh = card({ state: 2, reps: 5 });
    const { client } = stubClient({ data: null, error: { message: 'invalid_review', code: '22023' } }, fresh);
    const res = await reviewCard(client, c, 3, { now: NOW });
    expect(res).toEqual({ stale: true, card: fresh });
  });

  it('other errors are thrown', async () => {
    const c = card();
    const { client } = stubClient({ data: null, error: { message: 'card_not_found', code: 'P0002' } }, c);
    await expect(reviewCard(client, c, 3, { now: NOW })).rejects.toMatchObject({ code: 'card_not_found' });
  });
});
