import type { AdminClient } from '../lib/supabase';
import { permanent } from '../lib/errors';
import { localDate, localMinutes } from './dates';
import type { CommittedSession, PlannerCourse, PlannerExam, PlannerInput, PlannerSet, SetKind } from './types';

const PAGE = 1000;

/** Read every row of a query (PostgREST caps a response at 1000 rows). `build` must order by a unique column. */
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(`planner read failed: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

const unique = <T>(list: T[]) => [...new Set(list)];

/**
 * Everything the planner needs for one learner, read with the admin client and scoped by `user_id` on every query.
 * Local dates are computed here (Intl, profile time zone) so `buildPlan` stays pure.
 */
export async function loadPlannerInput(db: AdminClient, userId: string, now: Date): Promise<PlannerInput> {
  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('timezone, daily_goal_minutes, daily_reminder_time')
    .eq('id', userId)
    .maybeSingle();
  if (profileError) throw new Error(`planner read failed: ${profileError.message}`);
  if (!profile) throw permanent('not_found', 'profile not found');

  const timezone = profile.timezone;
  const today = localDate(now, timezone);
  const base: PlannerInput = {
    userId,
    now: now.toISOString(),
    timezone,
    dailyGoalMinutes: profile.daily_goal_minutes,
    reminderTime: profile.daily_reminder_time,
    today,
    nowMinutes: localMinutes(now, timezone),
    exams: [],
    courses: [],
    sets: [],
    committed: [],
  };

  const { data: examRows, error: examError } = await db
    .from('exams')
    .select('id, course_id, name, starts_at')
    .eq('user_id', userId)
    .eq('add_to_planner', true)
    .gt('starts_at', now.toISOString())
    .order('starts_at')
    .order('id');
  if (examError) throw new Error(`planner read failed: ${examError.message}`);

  const committed = await loadCommitted(db, userId, today);
  const courseIds = unique((examRows ?? []).map((e) => e.course_id));
  if (courseIds.length === 0) return { ...base, committed };

  const { data: courseRows, error: courseError } = await db
    .from('courses')
    .select('id, name, mastery, is_archived')
    .eq('user_id', userId)
    .in('id', courseIds);
  if (courseError) throw new Error(`planner read failed: ${courseError.message}`);
  const live = (courseRows ?? []).filter((c) => !c.is_archived);
  const liveIds = new Set(live.map((c) => c.id));
  if (liveIds.size === 0) return { ...base, committed };

  const exams: PlannerExam[] = (examRows ?? [])
    .filter((e) => liveIds.has(e.course_id))
    .map((e) => ({ id: e.id, courseId: e.course_id, name: e.name, day: localDate(e.starts_at, timezone) }));

  const topicRows = await fetchAll((from, to) =>
    db.from('topics').select('id, course_id, name, mastery').eq('user_id', userId).in('course_id', [...liveIds]).order('id').range(from, to),
  );
  const courses: PlannerCourse[] = live.map((c) => ({
    id: c.id,
    name: c.name,
    mastery: Number(c.mastery) || 0,
    topics: topicRows.filter((t) => t.course_id === c.id).map((t) => ({ id: t.id, name: t.name, mastery: Number(t.mastery) || 0 })),
  }));

  const sets = await loadSets(db, userId, [...liveIds], timezone);
  return { ...base, exams, courses, sets, committed };
}

/** Sessions the plan must not touch: manual ones and finished ones, from today on. */
async function loadCommitted(db: AdminClient, userId: string, today: string): Promise<CommittedSession[]> {
  const columns = 'id, course_id, day, start_time, duration_minutes';
  const manual = await fetchAll((from, to) =>
    db.from('study_sessions').select(columns).eq('user_id', userId).gte('day', today).eq('is_generated', false).order('id').range(from, to),
  );
  const done = await fetchAll((from, to) =>
    db.from('study_sessions').select(columns).eq('user_id', userId).gte('day', today).eq('done', true).order('id').range(from, to),
  );
  const seen = new Set<string>();
  const out: CommittedSession[] = [];
  for (const r of [...manual, ...done]) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    out.push({ day: r.day, startTime: r.start_time, durationMinutes: r.duration_minutes, courseId: r.course_id });
  }
  return out;
}

async function loadSets(db: AdminClient, userId: string, courseIds: string[], timezone: string): Promise<PlannerSet[]> {
  const setRows = await fetchAll((from, to) =>
    db
      .from('study_sets')
      .select('id, course_id, kind, title, created_at')
      .eq('user_id', userId)
      .eq('status', 'ready')
      .in('course_id', courseIds)
      .order('id')
      .range(from, to),
  );
  if (setRows.length === 0) return [];

  const idsOf = (kind: SetKind) => setRows.filter((s) => s.kind === kind).map((s) => s.id);
  const sets = new Map<string, PlannerSet>(
    setRows.map((s) => [
      s.id,
      { id: s.id, courseId: s.course_id, kind: s.kind as SetKind, title: s.title, createdAt: s.created_at, topicIds: [], dueDays: [], newCards: 0, unfinishedParts: 0, podcastMinutes: null },
    ]),
  );
  const addTopic = (setId: string, topicId: string | null) => {
    const ids = sets.get(setId)?.topicIds;
    if (ids && topicId && !ids.includes(topicId)) ids.push(topicId);
  };

  const flashIds = idsOf('flashcards');
  if (flashIds.length > 0) {
    const cards = await fetchAll((from, to) =>
      db.from('flashcards').select('id, study_set_id, topic_id, state, due').eq('user_id', userId).in('study_set_id', flashIds).order('id').range(from, to),
    );
    for (const c of cards) {
      const set = sets.get(c.study_set_id);
      if (!set) continue;
      addTopic(set.id, c.topic_id);
      if (c.state === 0) set.newCards++;
      else set.dueDays.push(localDate(c.due, timezone));
    }
    for (const id of flashIds) sets.get(id)!.dueDays.sort();
  }

  const quizIds = idsOf('quiz');
  if (quizIds.length > 0) {
    const rows = await fetchAll((from, to) =>
      db.from('quiz_questions').select('id, study_set_id, topic_id').eq('user_id', userId).in('study_set_id', quizIds).order('id').range(from, to),
    );
    for (const r of rows) addTopic(r.study_set_id, r.topic_id);
  }

  const testIds = idsOf('written_test');
  if (testIds.length > 0) {
    const rows = await fetchAll((from, to) =>
      db.from('test_questions').select('id, study_set_id, topic_id').eq('user_id', userId).in('study_set_id', testIds).order('id').range(from, to),
    );
    for (const r of rows) addTopic(r.study_set_id, r.topic_id);
  }

  const lessonIds = idsOf('lesson');
  if (lessonIds.length > 0) {
    const rows = await fetchAll((from, to) =>
      db.from('lesson_parts').select('id, study_set_id, completed_at').eq('user_id', userId).in('study_set_id', lessonIds).order('id').range(from, to),
    );
    for (const r of rows) {
      const set = sets.get(r.study_set_id);
      if (set && r.completed_at === null) set.unfinishedParts++;
    }
  }

  const podcastIds = idsOf('podcast');
  if (podcastIds.length > 0) {
    const { data, error } = await db.from('podcasts').select('study_set_id, duration_seconds, length_minutes').eq('user_id', userId).in('study_set_id', podcastIds);
    if (error) throw new Error(`planner read failed: ${error.message}`);
    for (const p of data ?? []) {
      const set = sets.get(p.study_set_id);
      if (set) set.podcastMinutes = p.duration_seconds !== null ? Math.ceil(p.duration_seconds / 60) : p.length_minutes;
    }
  }

  return [...sets.values()];
}
