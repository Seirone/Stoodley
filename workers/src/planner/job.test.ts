import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FakeSupabase, fakeRunContext, seedCourse, seedJob } from '../lib/testing';
import { runJob } from '../lib/trigger/run-job';
import { generatePlanJob } from './job';
import { loadPlannerInput } from './load-input';

// 2026-12-02T03:00Z is 2026-12-01 19:00 in Los Angeles (the seeded learner's time zone).
const NOW = new Date('2026-12-02T03:00:00.000Z');

type Row = Record<string, unknown>;

/** planner_replace_sessions as the SQL function does it, on the fake tables. */
function registerReplace(db: FakeSupabase) {
  const calls: Record<string, unknown>[] = [];
  db.onRpc('planner_replace_sessions', (args) => {
    calls.push(args);
    const userId = String(args.p_user_id);
    const from = String(args.p_from_day);
    const sessions = args.p_sessions as Row[];
    if (!Array.isArray(sessions) || sessions.length > 500) throw { message: 'invalid_plan', code: '22023' };
    db.tables.study_sessions = db.table('study_sessions').filter((s) => !(s.user_id === userId && s.is_generated && !s.done && String(s.day) >= from));
    for (const s of sessions) db.seed('study_sessions', { ...s, user_id: userId, done: false, done_at: null, is_generated: true });
    const plan = args.p_plan as Row;
    const row = {
      user_id: userId,
      generated_at: new Date().toISOString(),
      from_day: from,
      horizon_end: plan.horizon_end ?? null,
      exam_count: plan.exam_count ?? 0,
      daily_goal_minutes: plan.daily_goal_minutes,
      session_count: sessions.length,
      insights: plan.insights ?? {},
      algorithm_version: plan.algorithm_version ?? 1,
    };
    const existing = db.table('study_plans').find((r) => r.user_id === userId);
    if (existing) Object.assign(existing, row);
    else db.seed('study_plans', row);
    return sessions.length;
  });
  return calls;
}

function setup(over: { goal?: number; timezone?: string } = {}) {
  const db = new FakeSupabase();
  const s = seedCourse(db);
  const profile = db.table('profiles').find((p) => p.id === s.userId)!;
  Object.assign(profile, { daily_goal_minutes: over.goal ?? 60, daily_reminder_time: '18:00:00', ...(over.timezone ? { timezone: over.timezone } : {}) });
  const calls = registerReplace(db);
  return { db, s, calls };
}

const addExam = (db: FakeSupabase, userId: string, courseId: string, over: Row = {}) =>
  String(db.seed('exams', { user_id: userId, course_id: courseId, name: 'Final', starts_at: '2026-12-12T03:00:00.000Z', add_to_planner: true, has_time: true, ...over })[0]!.id);

const addSet = (db: FakeSupabase, userId: string, courseId: string, kind: string, over: Row = {}) =>
  String(db.seed('study_sets', { user_id: userId, course_id: courseId, kind, status: 'ready', title: `${kind} set`, settings: {}, item_count: 3, ...over })[0]!.id);

describe('loadPlannerInput', () => {
  it('reads profile, upcoming planner exams, topics, ready sets and card state with local dates', async () => {
    const { db, s } = setup();
    const exam = addExam(db, s.userId, s.courseId);
    const quiz = addSet(db, s.userId, s.courseId, 'quiz');
    db.seed('quiz_questions', [
      { user_id: s.userId, study_set_id: quiz, position: 0, topic_id: s.topicIds.Glycolysis },
      { user_id: s.userId, study_set_id: quiz, position: 1, topic_id: s.topicIds.Glycolysis },
      { user_id: s.userId, study_set_id: quiz, position: 2, topic_id: null },
    ]);
    const cards = addSet(db, s.userId, s.courseId, 'flashcards');
    db.seed('flashcards', [
      { user_id: s.userId, study_set_id: cards, topic_id: null, state: 0, due: '2026-12-02T00:00:00.000Z' },
      { user_id: s.userId, study_set_id: cards, topic_id: s.topicIds['Krebs cycle'], state: 2, due: '2026-12-04T06:30:00.000Z' }, // Dec 3 22:30 LA
      { user_id: s.userId, study_set_id: cards, topic_id: null, state: 1, due: '2026-12-01T10:00:00.000Z' },
    ]);
    const lesson = addSet(db, s.userId, s.courseId, 'lesson');
    db.seed('lesson_parts', [
      { user_id: s.userId, study_set_id: lesson, position: 0, title: 'a', completed_at: '2026-11-30T00:00:00.000Z', content: {} },
      { user_id: s.userId, study_set_id: lesson, position: 1, title: 'b', completed_at: null, content: {} },
    ]);
    const pod = addSet(db, s.userId, s.courseId, 'podcast');
    db.seed('podcasts', { study_set_id: pod, user_id: s.userId, length_minutes: 10, duration_seconds: 601 });
    addSet(db, s.userId, s.courseId, 'notes', { status: 'generating' }); // not ready: ignored

    const input = await loadPlannerInput(db.asClient(), s.userId, NOW);
    expect(input).toMatchObject({ userId: s.userId, timezone: 'America/Los_Angeles', dailyGoalMinutes: 60, reminderTime: '18:00:00', today: '2026-12-01' });
    expect(input.exams).toEqual([{ id: exam, courseId: s.courseId, name: 'Final', day: '2026-12-11' }]);
    expect(input.courses).toHaveLength(1);
    expect(input.courses[0]!.topics.map((t) => t.name).sort()).toEqual(['Glycolysis', 'Krebs cycle']);
    expect(input.sets.map((x) => x.kind).sort()).toEqual(['flashcards', 'lesson', 'podcast', 'quiz']);
    const get = (id: string) => input.sets.find((x) => x.id === id)!;
    expect(get(quiz).topicIds).toEqual([s.topicIds.Glycolysis]);
    expect(get(cards)).toMatchObject({ newCards: 1, dueDays: ['2026-12-01', '2026-12-03'], topicIds: [s.topicIds['Krebs cycle']] });
    expect(get(lesson).unfinishedParts).toBe(1);
    expect(get(pod).podcastMinutes).toBe(11);
  });

  it('computes exam days in the learner time zone', async () => {
    const la = setup();
    addExam(la.db, la.s.userId, la.s.courseId, { starts_at: '2026-12-12T07:30:00.000Z' });
    expect((await loadPlannerInput(la.db.asClient(), la.s.userId, NOW)).exams[0]!.day).toBe('2026-12-11');
    const manila = setup({ timezone: 'Asia/Manila' });
    addExam(manila.db, manila.s.userId, manila.s.courseId, { starts_at: '2026-12-12T07:30:00.000Z' });
    const input = await loadPlannerInput(manila.db.asClient(), manila.s.userId, NOW);
    expect(input.exams[0]!.day).toBe('2026-12-12');
    expect(input.today).toBe('2026-12-02');
  });

  it('skips past exams, exams outside the planner, archived courses and other learners', async () => {
    const { db, s } = setup();
    addExam(db, s.userId, s.courseId, { starts_at: '2026-11-20T10:00:00.000Z' });
    addExam(db, s.userId, s.courseId, { add_to_planner: false });
    const other = seedCourse(db);
    addExam(db, other.userId, other.courseId);
    expect((await loadPlannerInput(db.asClient(), s.userId, NOW)).exams).toEqual([]);

    const keep = addExam(db, s.userId, s.courseId);
    expect((await loadPlannerInput(db.asClient(), s.userId, NOW)).exams.map((e) => e.id)).toEqual([keep]);
    db.table('courses').find((c) => c.id === s.courseId)!.is_archived = true;
    const archived = await loadPlannerInput(db.asClient(), s.userId, NOW);
    expect(archived.exams).toEqual([]);
    expect(archived.courses).toEqual([]);
  });

  it('collects committed sessions (manual or done) from today and ignores generated ones', async () => {
    const { db, s } = setup();
    addExam(db, s.userId, s.courseId);
    const base = { user_id: s.userId, course_id: s.courseId, kind: 'notes', title: 't', duration_minutes: 30, start_time: '17:00:00' };
    db.seed('study_sessions', [
      { ...base, day: '2026-12-03', is_generated: false, done: false },
      { ...base, day: '2026-12-04', is_generated: true, done: true },
      { ...base, day: '2026-12-05', is_generated: true, done: false },
      { ...base, day: '2026-11-30', is_generated: false, done: false },
      { ...base, day: '2026-12-06', is_generated: false, done: true },
    ]);
    const input = await loadPlannerInput(db.asClient(), s.userId, NOW);
    expect(input.committed.map((c) => c.day).sort()).toEqual(['2026-12-03', '2026-12-04', '2026-12-06']);
    expect(input.committed[0]).toMatchObject({ durationMinutes: 30, courseId: s.courseId, startTime: '17:00:00' });
  });

  it('pages through more than 1000 cards', async () => {
    const { db, s } = setup();
    addExam(db, s.userId, s.courseId);
    const cards = addSet(db, s.userId, s.courseId, 'flashcards');
    db.seed('flashcards', Array.from({ length: 1250 }, () => ({ user_id: s.userId, study_set_id: cards, topic_id: null, state: 2, due: '2026-12-05T20:00:00.000Z' })));
    const input = await loadPlannerInput(db.asClient(), s.userId, NOW);
    expect(input.sets[0]!.dueDays).toHaveLength(1250);
  });
});

describe('generate-plan job', () => {
  const run = (db: FakeSupabase, jobId: string, attempt = 1) =>
    runJob({ kind: 'generate_plan', jobId, ctx: fakeRunContext(attempt), db: db.asClient() }, (job) => generatePlanJob({ db: db.asClient(), now: () => NOW }, job));
  const job = (db: FakeSupabase, userId: string, row: Row = {}) => {
    const id = seedJob(db, { userId, kind: 'generate_plan', input: { reason: 'manual', ...row } });
    return db.table('jobs').find((j) => j.id === id)!;
  };

  it('builds and stores the plan: sessions, header, job output', async () => {
    const { db, s, calls } = setup({ goal: 90 });
    const exam = addExam(db, s.userId, s.courseId);
    const quiz = addSet(db, s.userId, s.courseId, 'quiz');
    db.seed('quiz_questions', { user_id: s.userId, study_set_id: quiz, position: 0, topic_id: s.topicIds.Glycolysis });
    const j = job(db, s.userId, { exam_id: exam });

    const res = await run(db, String(j.id));
    expect(res.skipped).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ p_user_id: s.userId, p_from_day: '2026-12-01' });
    const stored = db.rows('study_sessions');
    expect(stored.length).toBeGreaterThan(5);
    expect(stored.every((r) => r.is_generated === true && r.exam_id === exam && r.user_id === s.userId)).toBe(true);
    expect(stored.some((r) => r.study_set_id === quiz)).toBe(true);
    const plan = db.rows('study_plans')[0]!;
    expect(plan).toMatchObject({ user_id: s.userId, from_day: '2026-12-01', horizon_end: '2026-12-10', exam_count: 1, daily_goal_minutes: 90, session_count: stored.length });
    expect((plan.insights as { exams: unknown[] }).exams).toHaveLength(1);

    const done = db.rows('jobs').find((r) => r.id === j.id)!;
    expect(done.status).toBe('succeeded');
    expect(done.output).toEqual({ sessions: stored.length, from_day: '2026-12-01', horizon_end: '2026-12-10', exams: 1, algorithm_version: 1 });
  });

  it('with no upcoming exam writes an empty plan and removes old generated sessions (manual and done stay)', async () => {
    const { db, s, calls } = setup();
    const base = { user_id: s.userId, course_id: s.courseId, kind: 'notes', title: 't', duration_minutes: 30, start_time: '17:00:00', day: '2026-12-05' };
    db.seed('study_sessions', [
      { ...base, title: 'old generated', is_generated: true, done: false },
      { ...base, title: 'manual', is_generated: false, done: false },
      { ...base, title: 'finished', is_generated: true, done: true },
      { ...base, title: 'past', is_generated: true, done: false, day: '2026-11-20' },
    ]);
    const j = job(db, s.userId);
    await run(db, String(j.id));
    expect((calls[0]!.p_sessions as unknown[]).length).toBe(0);
    expect(db.rows('study_sessions').map((r) => r.title).sort()).toEqual(['finished', 'manual', 'past']);
    expect(db.rows('study_plans')[0]).toMatchObject({ exam_count: 0, horizon_end: null, session_count: 0, insights: { exams: [], weakest_topic: null, minutes_by_day: {}, rest_days: [], courses_without_material: [] } });
    expect(db.rows('jobs').find((r) => r.id === j.id)!.output).toMatchObject({ sessions: 0, exams: 0, horizon_end: null });
  });

  it('is idempotent: a second run replaces the generated sessions instead of duplicating them', async () => {
    const { db, s } = setup();
    addExam(db, s.userId, s.courseId);
    await run(db, String(job(db, s.userId).id));
    const first = db.rows('study_sessions').length;
    await run(db, String(job(db, s.userId).id));
    expect(db.rows('study_sessions').length).toBe(first);
    expect(db.rows('study_plans')).toHaveLength(1);
  });

  it('fails the job permanently when the learner has no profile', async () => {
    const { db, s } = setup();
    db.tables.profiles = [];
    const j = job(db, s.userId);
    await expect(run(db, String(j.id))).rejects.toThrow(/not_found/);
    const row = db.rows('jobs').find((r) => r.id === j.id)!;
    expect(row.status).toBe('failed');
    expect(String(row.error)).toMatch(/^not_found/);
  });

  it('retries when the RPC fails, and fails the job on the last attempt', async () => {
    const { db, s } = setup();
    addExam(db, s.userId, s.courseId);
    db.onRpc('planner_replace_sessions', () => {
      throw { message: 'connection reset', code: '08006' };
    });
    const j = job(db, s.userId);
    await expect(run(db, String(j.id), 1)).rejects.toThrow(/planner_replace_sessions failed/);
    expect(db.rows('jobs').find((r) => r.id === j.id)!.status).toBe('running');
    db.rows('jobs').find((r) => r.id === j.id)!.updated_at = new Date(Date.now() - 20 * 60_000).toISOString(); // the first run is long gone
    await expect(run(db, String(j.id), 3)).rejects.toThrow();
    expect(db.rows('jobs').find((r) => r.id === j.id)!.status).toBe('failed');
  });

  it('skips quietly when the job row is gone', async () => {
    const { db } = setup();
    const res = await run(db, randomUUID());
    expect(res.skipped).toBe('not_found');
  });
});
