import { describe, expect, it } from 'vitest';
import type { StoodleyClient } from './client';
import { StoodleyError } from './errors';
import { LINK_ERROR_MESSAGES } from './links';
import { notificationContent, notificationText, type NotificationItem } from './notification-text';
import { countUnreadNotifications, listNotifications, markNotificationsRead } from './queries/inbox';
import { addLinkMaterial, listMediaMaterials } from './queries/materials';
import { updateSettings } from './queries/profile';
import { search } from './queries/search';
import { settingsPatchSchema } from './schemas';

const COURSE = '22222222-2222-4222-8222-222222222222';
const SET_A = '33333333-3333-4333-8333-333333333333';

type Call = { target: string; method: string; args: unknown[] };

/** Records every builder / rpc call; every chain resolves to `result`. */
function stubClient(result: { data?: unknown; error?: unknown; count?: number | null } = {}) {
  const calls: Call[] = [];
  const res = { data: result.data ?? null, error: result.error ?? null, count: result.count ?? null };
  const chain = (target: string): unknown =>
    new Proxy(
      {},
      {
        get(_t, prop: string) {
          if (prop === 'then') return (resolve: (v: unknown) => unknown) => Promise.resolve(res).then(resolve);
          return (...args: unknown[]) => {
            calls.push({ target, method: prop, args });
            return chain(target);
          };
        },
      },
    );
  const client = {
    auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'u1' } } }, error: null }) },
    from: (table: string) => {
      calls.push({ target: table, method: 'from', args: [] });
      return chain(table);
    },
    rpc: (fn: string, args: unknown) => {
      calls.push({ target: fn, method: 'rpc', args: [args] });
      return chain(fn);
    },
  } as unknown as StoodleyClient;
  return { client, calls, methods: (m: string) => calls.filter((c) => c.method === m) };
}

const caught = async (p: Promise<unknown>): Promise<StoodleyError> => {
  try {
    await p;
  } catch (e) {
    return e as StoodleyError;
  }
  throw new Error('expected rejection');
};

/* ------------------------------------------------------------------ notification copy */

describe('notificationText / notificationContent', () => {
  const ready: NotificationItem = {
    id: 1,
    kind: 'study_set_ready',
    data: { study_set_ids: [SET_A], batch_id: null, course_id: COURSE, ready_count: 1, failed_count: 0, title: 'Cell biology', kind: 'flashcards' },
    created_at: '2026-12-03T10:00:00Z',
    read_at: null,
  };

  it('renders the same copy as the push, with the deep link as url', () => {
    expect(notificationText(ready)).toEqual({
      title: 'Your flashcards is ready',
      body: '“Cell biology” is ready to study.',
      url: `/study-sets/${SET_A}`,
      data: { type: 'study_set_ready', url: `/study-sets/${SET_A}`, study_set_ids: [SET_A], batch_id: null, course_id: COURSE },
    });
  });

  it('covers every kind', () => {
    expect(notificationText({ kind: 'daily_reminder', data: { day: '2026-12-03', minutes_today: 10, goal_minutes: 30, sessions_left: 0, minutes_planned_left: 0 } }))
      .toMatchObject({ title: 'Time to study', body: "20 min to reach today's goal", url: '/planner' });
    expect(notificationText({ kind: 'streak_at_risk', data: { day: '2026-12-03', streak: 4 } })).toMatchObject({ title: 'Keep your 4-day streak', url: '/' });
    expect(
      notificationText({
        kind: 'exam_countdown',
        data: { exam_id: 'e1', exam_name: 'Final', course_id: COURSE, course_name: 'Biology', days_left: 3, starts_at: '', readiness: 71.6 },
      }),
    ).toMatchObject({ title: 'Biology: Final in 3 days', body: "You're 72% ready. Today's plan is waiting.", url: `/courses/${COURSE}` });
    expect(notificationContent('study_set_ready', { ...ready.data, study_set_ids: [SET_A, 'x'], ready_count: 2, failed_count: 1 } as never).body).toBe(
      "2 study sets from “Cell biology” are ready. 1 couldn't be generated.",
    );
    expect(() => notificationContent('nope' as never, {} as never)).toThrow(/unknown notification kind/);
  });
});

/* ------------------------------------------------------------------ inbox queries */

describe('inbox queries', () => {
  it('listNotifications selects only the granted columns, newest first, paginates and drops unknown kinds', async () => {
    const rows = [
      { id: '9', kind: 'streak_at_risk', data: { day: 'd', streak: 3 }, created_at: '2026-12-03T10:00:00Z', read_at: null },
      { id: 8, kind: 'future_kind', data: {}, created_at: '2026-12-02T10:00:00Z', read_at: null },
    ];
    const s = stubClient({ data: rows });
    const items = await listNotifications(s.client, { limit: 500, before: '2026-12-04T00:00:00Z' });
    expect(items).toEqual([{ id: 9, kind: 'streak_at_risk', data: { day: 'd', streak: 3 }, created_at: '2026-12-03T10:00:00Z', read_at: null }]);
    expect(s.methods('select')[0]!.args).toEqual(['id, kind, data, created_at, read_at']);
    expect(s.methods('lt')[0]!.args).toEqual(['created_at', '2026-12-04T00:00:00Z']);
    expect(s.methods('order').map((c) => c.args)).toEqual([['created_at', { ascending: false }], ['id', { ascending: false }]]);
    expect(s.methods('limit')[0]!.args).toEqual([100]);
    expect((await caught(listNotifications(s.client, { before: 'yesterday' }))).code).toBe('validation');
  });

  it('countUnreadNotifications is a head count of unread rows', async () => {
    const s = stubClient({ count: 4 });
    expect(await countUnreadNotifications(s.client)).toBe(4);
    expect(s.methods('select')[0]!.args).toEqual(['id', { count: 'exact', head: true }]);
    expect(s.methods('is')[0]!.args).toEqual(['read_at', null]);
    expect(await countUnreadNotifications(stubClient({ count: null }).client)).toBe(0);
  });

  it('markNotificationsRead: ids or all; validates', async () => {
    const s = stubClient({ data: 2 });
    expect(await markNotificationsRead(s.client, [1, 2])).toBe(2);
    expect(await markNotificationsRead(s.client, 'all')).toBe(2);
    expect(s.methods('rpc').map((c) => [c.target, c.args[0]])).toEqual([
      ['mark_notifications_read', { p_ids: [1, 2] }],
      ['mark_notifications_read', {}],
    ]);
    expect(await markNotificationsRead(s.client, [])).toBe(0);
    expect((await caught(markNotificationsRead(s.client, [1.5]))).code).toBe('validation');
    expect((await caught(markNotificationsRead(s.client, Array.from({ length: 501 }, (_, i) => i + 1)))).code).toBe('invalid_ids');
    expect(s.methods('rpc')).toHaveLength(2);
    const err = stubClient({ error: { message: 'not_authenticated', code: '42501' } });
    expect((await caught(markNotificationsRead(err.client, 'all'))).code).toBe('not_authenticated');
  });
});

/* ------------------------------------------------------------------ search */

describe('search', () => {
  it('skips the request under 2 characters; clamps the limit; passes q/max', async () => {
    const s = stubClient({ data: [{ type: 'course', id: 'c', title: 'Biology', subtitle: null, course_id: 'c', course_name: 'Biology', course_color: 'green', kind: null }] });
    expect(await search(s.client, ' b ')).toEqual([]);
    expect(s.calls).toHaveLength(0);
    const r = await search(s.client, '  bio ', { limit: 999 });
    expect(r[0]!.title).toBe('Biology');
    expect(s.methods('rpc')[0]!.args[0]).toEqual({ q: 'bio', max: 50 });
    await search(s.client, 'bio', { limit: 0 });
    expect(s.methods('rpc')[1]!.args[0]).toEqual({ q: 'bio', max: 1 });
  });
});

/* ------------------------------------------------------------------ link materials + media list */

describe('addLinkMaterial', () => {
  const material = { id: 'm1', kind: 'video', status: 'uploaded', source_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };

  it('classifies, canonicalises YouTube links and lets the worker fill the title', async () => {
    const s = stubClient({ data: { material, job_id: 'j1' } });
    const out = await addLinkMaterial(s.client, { courseId: COURSE, url: 'youtu.be/dQw4w9WgXcQ?si=x' });
    expect(out).toEqual({ material, job_id: 'j1' });
    expect(s.methods('rpc')[0]).toMatchObject({
      target: 'create_link_material',
      args: [{ p_course_id: COURSE, p_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', p_kind: 'video', p_title: undefined }],
    });
  });

  it('direct files default to their file name; an explicit title wins', async () => {
    const s = stubClient({ data: { material, job_id: 'j1' } });
    await addLinkMaterial(s.client, { courseId: COURSE, url: 'https://cdn.example.org/week_1.mp3' });
    await addLinkMaterial(s.client, { courseId: COURSE, url: 'https://cdn.example.org/week_1.mp3', title: '  My title ' });
    expect(s.methods('rpc').map((c) => (c.args[0] as Record<string, unknown>).p_title)).toEqual(['week 1', 'My title']);
    expect((s.methods('rpc')[0]!.args[0] as Record<string, unknown>).p_kind).toBe('audio');
  });

  it('rejects unsupported links and bad input before any request', async () => {
    const s = stubClient();
    const e1 = await caught(addLinkMaterial(s.client, { courseId: COURSE, url: 'https://example.org/article' }));
    expect([e1.code, e1.message]).toEqual(['unsupported_link', LINK_ERROR_MESSAGES.unsupported_link]);
    expect((await caught(addLinkMaterial(s.client, { courseId: COURSE, url: 'not a link' }))).code).toBe('invalid_url');
    expect((await caught(addLinkMaterial(s.client, { courseId: 'nope', url: 'https://youtu.be/dQw4w9WgXcQ' }))).code).toBe('validation');
    expect(s.calls).toHaveLength(0);
  });

  it('maps server errors (quota)', async () => {
    const s = stubClient({ error: { message: 'quota_exceeded', details: '{"metric":"uploads","limit":5,"used":5,"plan":"free"}' } });
    const e = await caught(addLinkMaterial(s.client, { courseId: COURSE, url: 'https://youtu.be/dQw4w9WgXcQ' }));
    expect(e.code).toBe('quota_exceeded');
    expect(e.quota).toEqual({ metric: 'uploads', limit: 5, used: 5, plan: 'free' });
  });
});

describe('listMediaMaterials', () => {
  it('reads material_overview: media kinds, not uploading, active courses, newest first', async () => {
    const s = stubClient({ data: [] });
    await listMediaMaterials(s.client);
    expect(s.calls[0]).toMatchObject({ target: 'material_overview', method: 'from' });
    expect(s.methods('in')[0]!.args).toEqual(['kind', ['audio', 'video', 'recording']]);
    expect(s.methods('neq')[0]!.args).toEqual(['status', 'uploading']);
    expect(s.methods('eq')[0]!.args).toEqual(['course_is_archived', false]);
    expect(s.methods('order')[0]!.args).toEqual(['created_at', { ascending: false }]);
    expect(s.methods('limit')[0]!.args).toEqual([50]);

    const t = stubClient({ data: [] });
    await listMediaMaterials(t.client, { limit: 5, kinds: ['video'], includeArchived: true });
    expect(t.methods('in')[0]!.args).toEqual(['kind', ['video']]);
    expect(t.methods('eq')).toHaveLength(0);
    expect(t.methods('limit')[0]!.args).toEqual([5]);
  });
});

/* ------------------------------------------------------------------ school */

describe('school on the profile', () => {
  it('trims, clears with "" or null, rejects over 120', () => {
    expect(settingsPatchSchema.parse({ school: '  UP Diliman ' })).toEqual({ school: 'UP Diliman' });
    expect(settingsPatchSchema.parse({ school: '   ' })).toEqual({ school: null });
    expect(settingsPatchSchema.parse({ school: null })).toEqual({ school: null });
    expect(settingsPatchSchema.safeParse({ school: 'x'.repeat(121) }).success).toBe(false);
  });

  it('updateSettings sends school', async () => {
    const s = stubClient({ data: { id: 'u1', school: 'UP Diliman' } });
    await updateSettings(s.client, { school: ' UP Diliman ' });
    expect(s.methods('update')[0]!.args).toEqual([{ school: 'UP Diliman' }]);
  });
});
