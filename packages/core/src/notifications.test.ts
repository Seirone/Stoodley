import { describe, expect, it } from 'vitest';
import { BADGE_CATALOGUE, BADGE_KEYS } from './badges';
import { NOTIFICATION_KINDS, NOTIFICATION_PREFERENCE } from './notifications';
import type { StoodleyClient } from './client';
import { getBadges, getNotificationSettings, updateNotificationSettings } from './queries/notifications';

const SETTINGS = {
  notify_daily_reminder: true,
  daily_reminder_time: '18:00:00',
  notify_exam_countdown: true,
  notify_streak_at_risk: true,
  notify_study_set_ready: true,
  quiet_hours_start: '22:00:00',
  quiet_hours_end: '07:00:00',
  timezone: 'UTC',
};

/** Minimal stand-in for the Supabase client: records calls, resolves every chain to `result`. */
function stubClient(result: { data: unknown; error: unknown }) {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const chain = (table: string): unknown =>
    new Proxy(
      {},
      {
        get(_t, prop: string) {
          if (prop === 'then') return (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
          return (...args: unknown[]) => {
            calls.push({ table, method: prop, args });
            return chain(table);
          };
        },
      },
    );
  const client = {
    from: (table: string) => chain(table),
    auth: { getSession: async () => ({ data: { session: { user: { id: 'user-1' } } }, error: null }) },
  };
  return { client: client as unknown as StoodleyClient, calls };
}

describe('contracts', () => {
  it('badge keys and catalogue agree (14, unique, SQL keys)', () => {
    expect(BADGE_KEYS).toHaveLength(14);
    expect(BADGE_CATALOGUE.map((b) => b.key)).toEqual([...BADGE_KEYS]);
    expect(new Set(BADGE_KEYS).size).toBe(14);
  });

  it('every kind has a preference column', () => {
    expect(Object.keys(NOTIFICATION_PREFERENCE).sort()).toEqual([...NOTIFICATION_KINDS].sort());
  });
});

describe('notification settings', () => {
  it('reads the settings columns', async () => {
    const { client, calls } = stubClient({ data: SETTINGS, error: null });
    expect(await getNotificationSettings(client)).toEqual(SETTINGS);
    expect(calls[0]).toMatchObject({ table: 'profiles', method: 'select' });
    expect(String(calls[0]!.args[0])).toContain('quiet_hours_start');
  });

  it('writes a validated patch to the learner profile', async () => {
    const { client, calls } = stubClient({ data: { ...SETTINGS, quiet_hours_start: '21:30' }, error: null });
    await updateNotificationSettings(client, { quiet_hours_start: '21:30', notify_streak_at_risk: false });
    const update = calls.find((c) => c.method === 'update')!;
    expect(update.args[0]).toEqual({ quiet_hours_start: '21:30', notify_streak_at_risk: false });
    expect(calls.find((c) => c.method === 'eq')!.args).toEqual(['id', 'user-1']);
  });

  it('rejects malformed times and unknown fields without touching the database', async () => {
    const { client, calls } = stubClient({ data: SETTINGS, error: null });
    for (const bad of ['25:00', '7:30', '18:60', 'noon', '']) {
      await expect(updateNotificationSettings(client, { daily_reminder_time: bad })).rejects.toMatchObject({ code: 'validation' });
    }
    await expect(updateNotificationSettings(client, { timezone: 'UTC' } as never)).rejects.toMatchObject({ code: 'validation' });
    expect(calls).toHaveLength(0);
  });

  it('accepts HH:MM:SS and equal quiet times (off)', async () => {
    const { client } = stubClient({ data: SETTINGS, error: null });
    await expect(updateNotificationSettings(client, { quiet_hours_start: '08:00:00', quiet_hours_end: '08:00' })).resolves.toBeTruthy();
  });

  it('an empty patch just reads', async () => {
    const { client, calls } = stubClient({ data: SETTINGS, error: null });
    await updateNotificationSettings(client, {});
    expect(calls.some((c) => c.method === 'update')).toBe(false);
  });
});

describe('getBadges', () => {
  it('merges the catalogue with earned rows, earned first by earned_at', async () => {
    const { client } = stubClient({
      data: [
        { badge: 'streak_7', earned_at: '2026-12-05T10:00:00Z' },
        { badge: 'first_upload', earned_at: '2026-12-01T10:00:00Z' },
      ],
      error: null,
    });
    const badges = await getBadges(client);
    expect(badges).toHaveLength(14);
    expect(badges.slice(0, 2).map((b) => [b.key, b.earned])).toEqual([
      ['first_upload', true],
      ['streak_7', true],
    ]);
    expect(badges.slice(2).every((b) => !b.earned && b.earned_at === null)).toBe(true);
    // the rest keep catalogue order
    expect(badges.slice(2).map((b) => b.key)).toEqual(BADGE_KEYS.filter((k) => k !== 'first_upload' && k !== 'streak_7'));
  });

  it('ignores unknown badge keys and handles none earned', async () => {
    const { client } = stubClient({ data: [{ badge: 'retired_badge', earned_at: '2026-12-01T10:00:00Z' }], error: null });
    const badges = await getBadges(client);
    expect(badges).toHaveLength(14);
    expect(badges.some((b) => b.earned)).toBe(false);
  });
});
