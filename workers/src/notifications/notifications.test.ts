import { describe, expect, it } from 'vitest';
import { FakePushSender, FakeSupabase, fakeExpoToken } from '../lib/testing';
import { checkPushReceipts, drainNotifications, renderNotification } from './index';

const USER = '11111111-1111-4111-8111-111111111111';
const COURSE = '22222222-2222-4222-8222-222222222222';
const SET_A = '33333333-3333-4333-8333-333333333333';
const SET_B = '44444444-4444-4444-8444-444444444444';
const EXAM = '55555555-5555-4555-8555-555555555555';

const studyReady = (over: Record<string, unknown> = {}) => ({
  study_set_ids: [SET_A],
  batch_id: null,
  course_id: COURSE,
  ready_count: 1,
  failed_count: 0,
  title: 'Cell biology',
  kind: 'flashcards',
  ...over,
});

describe('renderNotification', () => {
  it('study set ready: single set', () => {
    const m = renderNotification('study_set_ready', studyReady(), { dedupeKey: `set:${SET_A}` });
    expect(m.title).toBe('Your flashcards is ready');
    expect(m.body).toBe('“Cell biology” is ready to study.');
    expect(m.data).toEqual({ type: 'study_set_ready', url: `/study-sets/${SET_A}`, study_set_ids: [SET_A], batch_id: null, course_id: COURSE });
    expect(m.channelId).toBe('default');
    expect(m.collapseId).toBe(`study_set_ready:set:${SET_A}`);
    expect(m.sound).toBeUndefined();
    expect(m.interruptionLevel).toBeUndefined();
  });

  it('study set ready: failures are mentioned and a batch opens the course', () => {
    expect(renderNotification('study_set_ready', studyReady({ failed_count: 1 })).body).toContain("1 couldn't be generated.");
    const m = renderNotification('study_set_ready', studyReady({ study_set_ids: [SET_A, SET_B], ready_count: 2, batch_id: 'b1' }));
    expect(m.title).toBe('Your study kit is ready');
    expect(m.body).toBe('2 study sets from “Cell biology” are ready.');
    expect(m.data.url).toBe(`/courses/${COURSE}`);
  });

  it('daily reminder: sessions left, or minutes to goal', () => {
    const base = { day: '2026-12-10', minutes_today: 10, goal_minutes: 30, sessions_left: 2, minutes_planned_left: 40 };
    const a = renderNotification('daily_reminder', base);
    expect(a.title).toBe('Time to study');
    expect(a.body).toBe('2 sessions planned today · 40 min');
    expect(a.data).toEqual({ type: 'daily_reminder', url: '/planner' });
    expect(a.channelId).toBe('reminders');
    expect(a.ttlSeconds).toBe(3600);
    expect(renderNotification('daily_reminder', { ...base, sessions_left: 1 }).body).toBe('1 session planned today · 40 min');
    expect(renderNotification('daily_reminder', { ...base, sessions_left: 0 }).body).toBe("20 min to reach today's goal");
  });

  it('streak at risk and exam countdown', () => {
    const s = renderNotification('streak_at_risk', { day: '2026-12-10', streak: 5 });
    expect(s.title).toBe('Keep your 5-day streak');
    expect(s.body).toBe('A few minutes of study before midnight keeps it going.');
    expect(s.data).toEqual({ type: 'streak_at_risk', url: '/' });
    const e = renderNotification('exam_countdown', {
      exam_id: EXAM, exam_name: 'Final', course_id: COURSE, course_name: 'Biology', days_left: 1, starts_at: '2026-12-11T09:00:00Z', readiness: 71,
    });
    expect(e.title).toBe('Biology: Final in 1 day');
    expect(e.body).toBe("You're 71% ready. Today's plan is waiting.");
    expect(e.data).toEqual({ type: 'exam_countdown', url: `/courses/${COURSE}`, exam_id: EXAM, course_id: COURSE });
    expect(renderNotification('exam_countdown', { exam_id: EXAM, exam_name: 'Final', course_id: COURSE, course_name: 'Bio', days_left: 7, starts_at: '', readiness: 0 }).title).toBe('Bio: Final in 7 days');
  });

  it('quiet rows are silent and passive', () => {
    const m = renderNotification('study_set_ready', studyReady(), { quiet: true });
    expect(m.sound).toBeNull();
    expect(m.interruptionLevel).toBe('passive');
  });

  it('daily reminders ignore quiet hours (the learner chose the time)', () => {
    const m = renderNotification('daily_reminder', { day: '2026-12-02', minutes_today: 0, goal_minutes: 30, sessions_left: 1, minutes_planned_left: 20 }, { quiet: true });
    expect(m.sound).not.toBeNull();
    expect(m.interruptionLevel).toBeUndefined();
  });
});

function setup() {
  const db = new FakeSupabase();
  const push = new FakePushSender();
  const rpcCalls: Record<string, unknown>[] = [];
  const deps = { db: db.asClient(), push };
  /** claim_notifications emulation: hand out pending rows and mark them sending. */
  db.onRpc('claim_notifications', (args) => {
    rpcCalls.push(args);
    const rows = db.rows('notification_log').filter((r) => r.status === 'pending');
    for (const r of rows) Object.assign(r, { status: 'sending', attempts: Number(r.attempts ?? 0) + 1 });
    return rows.map((r) => ({ ...r }));
  });
  const token = (n: number, userId = USER, platform = 'ios') => {
    const t = fakeExpoToken(n);
    db.seed('push_tokens', { user_id: userId, token: t, platform });
    return t;
  };
  const queue = (over: Record<string, unknown> = {}) =>
    db.seed('notification_log', {
      user_id: USER,
      kind: 'study_set_ready',
      dedupe_key: `set:${SET_A}`,
      data: studyReady(),
      status: 'pending',
      quiet: false,
      attempts: 0,
      ...over,
    })[0]!;
  const row = (id: unknown) => db.rows('notification_log').find((r) => r.id === id)!;
  return { db, push, deps, token, queue, row, rpcCalls };
}

describe('drainNotifications', () => {
  it('sends one message per device and marks the row sent with tickets', async () => {
    const { db, push, deps, token, queue, row, rpcCalls } = setup();
    const t1 = token(1);
    const t2 = token(2, USER, 'android');
    token(3, USER, 'web');
    const r = queue();
    const res = await drainNotifications(deps, { limit: 50 });
    expect(rpcCalls).toEqual([{ p_limit: 50 }]);
    expect(res).toMatchObject({ claimed: 1, sent: 1, skipped: 0, failed: 0, retried: 0 });
    expect(push.sent.map((m) => m.to).sort()).toEqual([t1, t2].sort());
    expect(push.sent[0]).toMatchObject({ channelId: 'default', collapseId: `study_set_ready:set:${SET_A}` });
    const saved = row(r.id);
    expect(saved.status).toBe('sent');
    expect(saved.sent_at).toBeTruthy();
    expect(saved.tickets).toHaveLength(2);
    expect(db.rows('push_tokens')).toHaveLength(3);
  });

  it('skips rows without a valid device token', async () => {
    const { push, deps, queue, row, token, db } = setup();
    const r = queue();
    const web = token(9, USER, 'web');
    void web;
    const res = await drainNotifications(deps);
    expect(res.skipped).toBe(1);
    expect(row(r.id)).toMatchObject({ status: 'skipped', error: 'no_device' });
    expect(push.sent).toHaveLength(0);
    // an invalid-format token is deleted and also counts as no device
    db.seed('push_tokens', { user_id: USER, token: 'not-an-expo-token', platform: 'ios' });
    const r2 = queue({ dedupe_key: 'set:other' });
    await drainNotifications(deps);
    expect(row(r2.id)).toMatchObject({ status: 'skipped', error: 'no_device' });
    expect(db.rows('push_tokens').some((t) => t.token === 'not-an-expo-token')).toBe(false);
  });

  it('deletes DeviceNotRegistered tokens; a row still counts as sent when another device accepted it', async () => {
    const { db, push, deps, token, queue, row } = setup();
    const dead = token(1);
    const live = token(2);
    push.unregistered.add(dead);
    const r = queue();
    const res = await drainNotifications(deps);
    expect(res).toMatchObject({ sent: 1, tokensDeleted: 1 });
    expect(row(r.id).status).toBe('sent');
    expect(db.rows('push_tokens').map((t) => t.token)).toEqual([live]);
  });

  it('a row whose only device is unregistered is skipped and the token removed', async () => {
    const { db, push, deps, token, queue, row } = setup();
    const dead = token(1);
    push.unregistered.add(dead);
    const r = queue();
    await drainNotifications(deps);
    expect(row(r.id)).toMatchObject({ status: 'skipped', error: 'no_device' });
    expect(db.rows('push_tokens')).toHaveLength(0);
  });

  it('transport errors put the row back to pending until the attempts are used up', async () => {
    const { push, deps, token, queue, row } = setup();
    token(1);
    push.failTransport = true;
    const r = queue();
    const res = await drainNotifications(deps);
    expect(res).toMatchObject({ retried: 1, sent: 0, failed: 0 });
    expect(row(r.id)).toMatchObject({ status: 'pending', error: 'transport_error' });
    const exhausted = queue({ dedupe_key: 'set:x', attempts: 2 }); // claim makes it attempt 3
    await drainNotifications(deps);
    expect(row(exhausted.id)).toMatchObject({ status: 'failed', error: 'transport_error' });
  });

  it('quiet rows are sent silently and passively', async () => {
    const { push, deps, token, queue } = setup();
    token(1);
    queue({ quiet: true });
    await drainNotifications(deps);
    expect(push.sent[0]).toMatchObject({ sound: null, interruptionLevel: 'passive' });
  });

  it('a bad row never aborts the others and a thrown send leaves rows retryable', async () => {
    const { push, deps, token, queue, row } = setup();
    token(1);
    const bad = queue({ kind: 'weird', dedupe_key: 'a' });
    const broken = queue({ kind: 'exam_countdown', dedupe_key: 'b', data: {} });
    const good = queue({ dedupe_key: 'c' });
    // 'exam_countdown' with empty data still renders (undefined parts), so only the unknown kind fails
    const res = await drainNotifications(deps);
    expect(row(bad.id)).toMatchObject({ status: 'failed', error: 'unknown_kind' });
    expect(row(good.id).status).toBe('sent');
    expect(['sent', 'failed']).toContain(row(broken.id).status);
    expect(res.claimed).toBe(3);

    const throwing = { ...push, isPushToken: push.isPushToken, getReceipts: push.getReceipts, send: async () => { throw new Error('boom'); } };
    const r = queue({ dedupe_key: 'd' });
    const res2 = await drainNotifications({ db: deps.db, push: throwing });
    expect(res2.retried).toBe(1);
    expect(row(r.id).status).toBe('pending');
  });

  it('throws when the claim RPC fails (the task run fails and is retried)', async () => {
    const { db, deps } = setup();
    db.onRpc('claim_notifications', () => {
      throw { message: 'boom', code: 'XX000' };
    });
    await expect(drainNotifications(deps)).rejects.toThrow(/claim_notifications failed/);
  });
});

describe('checkPushReceipts', () => {
  const NOW = new Date('2026-12-10T12:00:00Z');
  const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

  it('deletes tokens with DeviceNotRegistered receipts and marks rows checked', async () => {
    const { db, push, deps, token, queue, row } = setup();
    const dead = token(1);
    const live = token(2);
    const r = queue({ status: 'sent', sent_at: ago(60), tickets: [{ token: dead, id: 'T1' }, { token: live, id: 'T2' }] });
    push.receipts.set('T1', { status: 'error', message: 'gone', error: 'DeviceNotRegistered' });
    push.receipts.set('T2', { status: 'ok' });
    const res = await checkPushReceipts(deps, { now: NOW });
    expect(res).toMatchObject({ rows: 1, tickets: 2, tokensDeleted: 1, checked: 1 });
    expect(db.rows('push_tokens').map((t) => t.token)).toEqual([live]);
    expect(row(r.id).receipts_checked_at).toBe(NOW.toISOString());
  });

  it('ignores rows that are too new, too old or already checked; waits for missing receipts', async () => {
    const { push, deps, token, queue, row } = setup();
    const t = token(1);
    const tooNew = queue({ dedupe_key: 'n', status: 'sent', sent_at: ago(10), tickets: [{ token: t, id: 'N' }] });
    const tooOld = queue({ dedupe_key: 'o', status: 'sent', sent_at: ago(25 * 60), tickets: [{ token: t, id: 'O' }] });
    const done = queue({ dedupe_key: 'd', status: 'sent', sent_at: ago(60), receipts_checked_at: ago(5), tickets: [{ token: t, id: 'D' }] });
    const notReady = queue({ dedupe_key: 'w', status: 'sent', sent_at: ago(60), tickets: [{ token: t, id: 'W' }] });
    const res = await checkPushReceipts(deps, { now: NOW });
    expect(push.receiptRequests).toEqual([['W']]);
    expect(res).toMatchObject({ rows: 1, tokensDeleted: 0, checked: 0 });
    expect(row(notReady.id).receipts_checked_at ?? null).toBeNull();
    expect(row(tooNew.id).receipts_checked_at ?? null).toBeNull();
    expect(row(tooOld.id).receipts_checked_at ?? null).toBeNull();
    expect(row(done.id).receipts_checked_at).toBe(ago(5));
  });

  it('does nothing when nothing is due (no Expo call)', async () => {
    const { push, deps } = setup();
    const res = await checkPushReceipts(deps, { now: NOW });
    expect(res.rows).toBe(0);
    expect(push.receiptRequests).toHaveLength(0);
  });
});
