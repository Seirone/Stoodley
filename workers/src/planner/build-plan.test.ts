import { EMPTY_PLAN_INSIGHTS } from '@stoodley/core';
import { describe, expect, it } from 'vitest';
import { buildPlan, HORIZON_DAYS } from './build-plan';
import { addDays, dayDiff, isSunday, parseTime } from './dates';
import type { PlannedSession, PlannerCourse, PlannerInput, PlannerSet } from './types';

// 2026-12-02 is a Wednesday; 2026-12-06, 12-13 and 12-20 are Sundays.
const TODAY = '2026-12-02';
const BIO = 'c0000000-0000-4000-8000-000000000001';
const CHEM = 'c0000000-0000-4000-8000-000000000002';
const T_ETC = 't0000000-0000-4000-8000-000000000001';
const T_GLY = 't0000000-0000-4000-8000-000000000002';
const T_KREBS = 't0000000-0000-4000-8000-000000000003';

let n = 0;
const id = (prefix: string) => `${prefix}0000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

function course(over: Partial<PlannerCourse> & { id?: string } = {}): PlannerCourse {
  return {
    id: BIO,
    name: 'Biology 101',
    mastery: 40,
    topics: [
      { id: T_ETC, name: 'Electron transport chain', mastery: 10 },
      { id: T_GLY, name: 'Glycolysis', mastery: 50 },
      { id: T_KREBS, name: 'Krebs cycle', mastery: 70 },
    ],
    ...over,
  };
}

function set(kind: PlannerSet['kind'], over: Partial<PlannerSet> = {}): PlannerSet {
  return {
    id: id('s'),
    courseId: BIO,
    kind,
    title: `${kind} set`,
    createdAt: '2026-11-20T10:00:00.000Z',
    topicIds: [T_ETC, T_GLY, T_KREBS],
    dueDays: [],
    newCards: 0,
    unfinishedParts: 0,
    podcastMinutes: null,
    ...over,
  };
}

function input(over: Partial<PlannerInput> = {}): PlannerInput {
  return {
    userId: 'u0000000-0000-4000-8000-000000000001',
    now: '2026-12-02T09:00:00.000Z',
    timezone: 'UTC',
    dailyGoalMinutes: 60,
    reminderTime: '18:00:00',
    today: TODAY,
    exams: [{ id: 'e0000000-0000-4000-8000-000000000001', courseId: BIO, name: 'Final', day: addDays(TODAY, 18) }],
    courses: [course()],
    sets: [set('quiz'), set('lesson', { unfinishedParts: 3 }), set('notes')],
    committed: [],
    ...over,
  };
}

const byDay = (sessions: PlannedSession[]) => {
  const m = new Map<string, PlannedSession[]>();
  for (const s of sessions) m.set(s.day, [...(m.get(s.day) ?? []), s]);
  return m;
};
const minutes = (list: PlannedSession[] = []) => list.reduce((s, x) => s + x.duration_minutes, 0);

describe('buildPlan', () => {
  it("never starts today's sessions in the past", () => {
    const plan = buildPlan(input({ nowMinutes: 21 * 60 + 2 }));
    const today = plan.sessions.filter((x) => x.day === TODAY);
    for (const x of today) expect(parseTime(x.start_time!)!).toBeGreaterThanOrEqual(21 * 60 + 5);
    for (const x of today) expect(parseTime(x.start_time!)! + x.duration_minutes).toBeLessThanOrEqual(22 * 60);
    const late = buildPlan(input({ nowMinutes: 21 * 60 + 58 }));
    expect(late.sessions.filter((x) => x.day === TODAY)).toHaveLength(0);
  });

  it('writes an empty plan when there is no upcoming exam', () => {
    const plan = buildPlan(input({ exams: [] }));
    expect(plan.sessions).toEqual([]);
    expect(plan.from_day).toBe(TODAY);
    expect(plan.plan).toMatchObject({ horizon_end: null, exam_count: 0, daily_goal_minutes: 60, algorithm_version: 1 });
    expect(plan.plan.insights).toEqual(EMPTY_PLAN_INSIGHTS);
  });

  it('is deterministic: the same input twice gives the same plan', () => {
    const inp = input({
      courses: [course(), course({ id: CHEM, name: 'Chemistry', mastery: 70, topics: [] })],
      exams: [
        { id: 'e0000000-0000-4000-8000-000000000001', courseId: BIO, name: 'Final', day: addDays(TODAY, 18) },
        { id: 'e0000000-0000-4000-8000-000000000002', courseId: CHEM, name: 'Midterm', day: addDays(TODAY, 9) },
      ],
      sets: [set('quiz'), set('flashcards', { dueDays: [addDays(TODAY, 3)], newCards: 12 }), set('quiz', { courseId: CHEM })],
    });
    const a = buildPlan(structuredClone(inp));
    const b = buildPlan(structuredClone(inp));
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.sessions.length).toBeGreaterThan(10);
  });

  it('plans from today until the day before the last exam', () => {
    const plan = buildPlan(input());
    const days = [...byDay(plan.sessions).keys()].sort();
    expect(days[0]).toBe(TODAY);
    expect(days.at(-1)).toBe(addDays(TODAY, 17));
    expect(plan.plan.horizon_end).toBe(addDays(TODAY, 17));
    expect(plan.plan.exam_count).toBe(1);
    expect(plan.plan.insights.exams).toEqual([
      { exam_id: 'e0000000-0000-4000-8000-000000000001', course_id: BIO, course_name: 'Biology 101', exam_name: 'Final', day: addDays(TODAY, 18), days_left: 18 },
    ]);
  });

  it('caps the horizon at 60 days', () => {
    const plan = buildPlan(input({ exams: [{ id: 'e0000000-0000-4000-8000-000000000009', courseId: BIO, name: 'Far', day: addDays(TODAY, 100) }] }));
    expect(plan.plan.horizon_end).toBe(addDays(TODAY, HORIZON_DAYS - 1));
    const days = [...byDay(plan.sessions).keys()].sort();
    expect(days.at(-1)).toBe(addDays(TODAY, 59));
    expect(plan.sessions.every((s) => s.day <= addDays(TODAY, 59))).toBe(true);
  });

  it('plans nothing when the only exam is today', () => {
    const plan = buildPlan(input({ exams: [{ id: 'e0000000-0000-4000-8000-000000000003', courseId: BIO, name: 'Today', day: TODAY }] }));
    expect(plan.sessions).toEqual([]);
    expect(plan.plan.horizon_end).toBeNull();
    expect(plan.plan.exam_count).toBe(1);
  });

  it('scales the daily minutes with exam proximity (intensity) and caps them at 180', () => {
    const exam = (days: number) => ({ id: 'e0000000-0000-4000-8000-000000000004', courseId: BIO, name: 'Final', day: addDays(TODAY, days) });
    const plan = buildPlan(input({ exams: [exam(30)], dailyGoalMinutes: 60 }));
    // Mon Dec 14 is 16 days before Dec 30 -> 1.0; the same exam seen from 12 days out -> 1.25 ... compare via minutes_by_day
    const mb = plan.plan.insights.minutes_by_day;
    const far = Object.entries(mb).filter(([d]) => !isSunday(d) && dayDiff(addDays(TODAY, 30), d) > 14);
    const mid = Object.entries(mb).filter(([d]) => !isSunday(d) && dayDiff(addDays(TODAY, 30), d) <= 14 && dayDiff(addDays(TODAY, 30), d) > 7);
    const near = Object.entries(mb).filter(([d]) => !isSunday(d) && dayDiff(addDays(TODAY, 30), d) <= 7 && dayDiff(addDays(TODAY, 30), d) > 3);
    const eve = Object.entries(mb).filter(([d]) => dayDiff(addDays(TODAY, 30), d) <= 3 && dayDiff(addDays(TODAY, 30), d) >= 1);
    const check = (rows: [string, number][], capacity: number) => {
      expect(rows.length).toBeGreaterThan(0);
      for (const [, m] of rows) {
        expect(m).toBeLessThanOrEqual(capacity);
        expect(m).toBeGreaterThanOrEqual(capacity - 15);
      }
    };
    check(far, 60);
    check(mid, 75);
    check(near, 90);
    check(eve.filter(([d]) => dayDiff(addDays(TODAY, 30), d) !== 3), 120);

    // 2 x 120 would be 240: capped at 180 (a single course tops out at 2 sessions of 60 minutes)
    const big = buildPlan(
      input({
        dailyGoalMinutes: 120,
        courses: [course(), course({ id: CHEM, name: 'Chemistry', mastery: 40, topics: [] })],
        exams: [exam(30), { ...exam(30), id: 'e0000000-0000-4000-8000-0000000000c1', courseId: CHEM }],
        sets: [set('quiz'), set('quiz', { courseId: CHEM, topicIds: [] })],
      }),
    );
    const last = big.plan.insights.minutes_by_day[addDays(TODAY, 28)]!;
    expect(last).toBeLessThanOrEqual(180);
    expect(last).toBeGreaterThan(150);
    const single = buildPlan(input({ exams: [exam(30)], dailyGoalMinutes: 120 })).plan.insights.minutes_by_day[addDays(TODAY, 28)]!;
    expect(single).toBeLessThanOrEqual(120);
  });

  it('turns Sundays into light-review rest days (unless the exam is within 3 days)', () => {
    const plan = buildPlan(input());
    const sunday = '2026-12-06';
    expect(plan.plan.insights.rest_days).toEqual(expect.arrayContaining([sunday, '2026-12-13']));
    expect(plan.plan.insights.rest_days).not.toContain('2026-12-20'); // the exam day itself is outside the horizon
    const rest = byDay(plan.sessions).get(sunday)!;
    expect(rest).toHaveLength(1);
    expect(rest[0]).toMatchObject({ kind: 'notes', title: 'Rest day · Light review', study_set_id: null, duration_minutes: 15 });

    // with due cards the rest day reviews flashcards only
    const due = buildPlan(input({ sets: [set('quiz'), set('flashcards', { dueDays: [sunday, sunday, sunday] })] }));
    const day = byDay(due.sessions).get(sunday)!;
    expect(day).toHaveLength(1);
    expect(day[0]!.kind).toBe('flashcards');
    expect(day[0]!.title).toBe('Flashcards · flashcards set');
    expect(day[0]!.duration_minutes).toBeLessThanOrEqual(15);

    // Sunday two days before the exam is a normal, intense day
    const near = buildPlan(input({ exams: [{ id: 'e0000000-0000-4000-8000-000000000005', courseId: BIO, name: 'Final', day: '2026-12-08' }] }));
    expect(near.plan.insights.rest_days).toEqual([]);
    expect(minutes(byDay(near.sessions).get('2026-12-06'))).toBeGreaterThan(60);
  });

  it('gives the weaker course more time, split in 5-minute blocks of at least 10', () => {
    const plan = buildPlan(
      input({
        courses: [course(), course({ id: CHEM, name: 'Chemistry', mastery: 85, topics: [] })],
        exams: [
          { id: 'e0000000-0000-4000-8000-000000000006', courseId: BIO, name: 'Bio final', day: addDays(TODAY, 25) },
          { id: 'e0000000-0000-4000-8000-000000000007', courseId: CHEM, name: 'Chem final', day: addDays(TODAY, 25) },
        ],
        sets: [set('quiz'), set('quiz', { courseId: CHEM, topicIds: [] })],
        dailyGoalMinutes: 90,
      }),
    );
    const monday = byDay(plan.sessions).get('2026-12-07')!;
    const bio = minutes(monday.filter((s) => s.course_id === BIO));
    const chem = minutes(monday.filter((s) => s.course_id === CHEM));
    expect(bio).toBeGreaterThan(chem);
    expect(chem).toBeGreaterThanOrEqual(10);
    for (const s of monday) expect(s.duration_minutes).toBeGreaterThanOrEqual(10);
    expect(bio + chem).toBeLessThanOrEqual(90);
  });

  it('gives the course whose exam is tomorrow at least 60% of the day', () => {
    const plan = buildPlan(
      input({
        courses: [course({ mastery: 95 }), course({ id: CHEM, name: 'Chemistry', mastery: 0, topics: [] })],
        exams: [
          { id: 'e0000000-0000-4000-8000-000000000008', courseId: BIO, name: 'Bio quiz', day: addDays(TODAY, 8) },
          { id: 'e0000000-0000-4000-8000-000000000009', courseId: CHEM, name: 'Chem final', day: addDays(TODAY, 20) },
        ],
        sets: [set('quiz'), set('quiz', { courseId: CHEM, topicIds: [] })],
        dailyGoalMinutes: 60,
      }),
    );
    const eve = byDay(plan.sessions).get(addDays(TODAY, 7))!;
    const total = minutes(eve);
    const bio = minutes(eve.filter((s) => s.course_id === BIO));
    expect(total).toBeGreaterThanOrEqual(100);
    expect(bio / total).toBeGreaterThanOrEqual(0.6);
  });

  it('schedules a full mock exam three days before the exam (written test preferred, 45-60 minutes)', () => {
    const written = set('written_test', { title: 'Midterm written test' });
    const plan = buildPlan(input({ sets: [set('quiz'), written, set('notes')], exams: [{ id: 'e0000000-0000-4000-8000-00000000000a', courseId: BIO, name: 'Final', day: addDays(TODAY, 10) }] }));
    const day = byDay(plan.sessions).get(addDays(TODAY, 7))!;
    const mock = day.filter((s) => s.title === 'Full mock exam');
    expect(mock).toHaveLength(1);
    expect(mock[0]).toMatchObject({ kind: 'written_test', study_set_id: written.id, exam_id: 'e0000000-0000-4000-8000-00000000000a' });
    expect(mock[0]!.duration_minutes).toBeGreaterThanOrEqual(45);
    expect(mock[0]!.duration_minutes).toBeLessThanOrEqual(60);
    expect(plan.sessions.filter((s) => s.title === 'Full mock exam')).toHaveLength(1);

    // quiz when there is no written test; none when there is neither
    const quizOnly = buildPlan(input({ sets: [set('quiz')], exams: [{ id: 'e0000000-0000-4000-8000-00000000000a', courseId: BIO, name: 'Final', day: addDays(TODAY, 10) }] }));
    expect(quizOnly.sessions.find((s) => s.title === 'Full mock exam')?.kind).toBe('quiz');
    const none = buildPlan(input({ sets: [set('notes')], exams: [{ id: 'e0000000-0000-4000-8000-00000000000a', courseId: BIO, name: 'Final', day: addDays(TODAY, 10) }] }));
    expect(none.sessions.find((s) => s.title === 'Full mock exam')).toBeUndefined();
  });

  it('projects flashcards due: a session on the due day, not before and not again after', () => {
    const cards = set('flashcards', { title: 'Respiration cards', dueDays: Array(12).fill(addDays(TODAY, 4)) });
    const plan = buildPlan(input({ sets: [set('quiz'), cards] }));
    const flashDays = plan.sessions.filter((s) => s.kind === 'flashcards').map((s) => s.day);
    expect(flashDays).toEqual([addDays(TODAY, 4)]);
    const s = plan.sessions.find((x) => x.kind === 'flashcards')!;
    expect(s.title).toBe('Flashcards · Respiration cards');
    expect(s.study_set_id).toBe(cards.id);
    expect(s.duration_minutes).toBe(clampCards(12));
  });

  it('adds up to 10 new cards to a flashcards session and picks the set with most cards', () => {
    const small = set('flashcards', { title: 'Small', dueDays: [TODAY], newCards: 0 });
    const big = set('flashcards', { title: 'Big', dueDays: [TODAY, TODAY], newCards: 30 });
    const plan = buildPlan(input({ sets: [small, big] }));
    const first = byDay(plan.sessions).get(TODAY)![0]!;
    expect(first.title).toBe('Flashcards · Big');
    expect(first.duration_minutes).toBe(clampCards(12)); // 2 due + 10 new
  });

  it('rotates the weakest topic and reports it in the insights', () => {
    const quizzes = [
      set('quiz', { title: 'Quiz ETC', topicIds: [T_ETC] }),
      set('quiz', { title: 'Quiz glycolysis', topicIds: [T_GLY] }),
      set('quiz', { title: 'Quiz krebs', topicIds: [T_KREBS] }),
    ];
    const plan = buildPlan(input({ sets: quizzes, dailyGoalMinutes: 25 }));
    const days = [...byDay(plan.sessions).entries()].sort(([a], [b]) => (a < b ? -1 : 1)).filter(([d]) => !isSunday(d));
    const titles = days.slice(0, 3).map(([, s]) => s[0]!.title);
    expect(titles).toEqual(['Quiz · Electron transport chain', 'Quiz · Glycolysis', 'Quiz · Krebs cycle']);
    expect(days[3]![1][0]!.title).toBe('Quiz · Electron transport chain'); // weakest again after the 2-day rotation
    expect(plan.plan.insights.weakest_topic).toEqual({ topic_id: T_ETC, name: 'Electron transport chain', course_id: BIO, mastery: 10, day: TODAY });
  });

  it('uses lesson, written test, notes and podcast sets when no quiz covers the topic', () => {
    const lesson = set('lesson', { title: 'Respiration lesson', unfinishedParts: 2, topicIds: [] });
    const p1 = buildPlan(input({ sets: [lesson], dailyGoalMinutes: 25 }));
    expect(byDay(p1.sessions).get(TODAY)![0]).toMatchObject({ kind: 'lesson', title: 'Lesson · Respiration lesson', study_set_id: lesson.id });
    const finished = set('lesson', { unfinishedParts: 0, topicIds: [] });
    const notes = set('notes', { title: 'Lecture notes', topicIds: [] });
    const p2 = buildPlan(input({ sets: [finished, notes], dailyGoalMinutes: 25 }));
    expect(byDay(p2.sessions).get(TODAY)![0]).toMatchObject({ kind: 'notes', title: 'Notes review · Electron transport chain', study_set_id: notes.id });
    // written tests only inside the last 10 days
    const test = set('written_test', { topicIds: [T_ETC] });
    const p3 = buildPlan(input({ sets: [test], dailyGoalMinutes: 25 }));
    expect(p3.sessions.find((s) => s.day === TODAY)!.kind).toBe('notes'); // no matching set 18 days out: fallback
    const dayBefore = byDay(p3.sessions).get(addDays(TODAY, 12))!;
    expect(dayBefore[0]).toMatchObject({ kind: 'written_test', title: 'Written test · Electron transport chain' });
    const pod = set('podcast', { title: 'Exam prep', podcastMinutes: 12, topicIds: [] });
    const longPod = set('podcast', { title: 'Long one', podcastMinutes: 40, topicIds: [] });
    const p4 = buildPlan(input({ sets: [longPod, pod], dailyGoalMinutes: 25 }));
    expect(byDay(p4.sessions).get(TODAY)![0]).toMatchObject({ kind: 'podcast', title: 'Podcast · Exam prep' });
  });

  it('falls back to "Review notes" when a course has no ready study set and reports it', () => {
    const plan = buildPlan(input({ sets: [] }));
    const first = byDay(plan.sessions).get(TODAY)![0]!;
    expect(first).toMatchObject({ kind: 'notes', title: 'Review notes · Biology 101', study_set_id: null, course_id: BIO });
    expect(plan.plan.insights.courses_without_material).toEqual([BIO]);
    expect(plan.plan.insights.weakest_topic).toBeNull();
    // a course with material is not listed
    expect(buildPlan(input()).plan.insights.courses_without_material).toEqual([]);
  });

  it('starts at the reminder time with 10-minute gaps and never ends after 22:00', () => {
    const plan = buildPlan(input({ dailyGoalMinutes: 120 }));
    const monday = byDay(plan.sessions).get('2026-12-07')!;
    expect(monday[0]!.start_time).toBe('18:00');
    const [a, b] = monday;
    expect(parseTime(b!.start_time)).toBe(parseTime(a!.start_time)! + a!.duration_minutes + 10);

    const late = buildPlan(input({ dailyGoalMinutes: 120, reminderTime: '21:30:00' }));
    for (const [, list] of byDay(late.sessions)) {
      const last = list[list.length - 1]!;
      expect(parseTime(last.start_time)! + last.duration_minutes).toBeLessThanOrEqual(22 * 60);
      expect(parseTime(list[0]!.start_time)!).toBeGreaterThanOrEqual(7 * 60);
    }
  });

  it('respects committed sessions: less capacity, later start, session limits', () => {
    const day = '2026-12-07';
    const free = buildPlan(input());
    const busy = buildPlan(input({ committed: [{ day, startTime: '18:00:00', durationMinutes: 40, courseId: BIO }] }));
    expect(minutes(byDay(busy.sessions).get(day))).toBeLessThanOrEqual(minutes(byDay(free.sessions).get(day)) - 40 + 5);
    expect(parseTime(byDay(busy.sessions).get(day)![0]!.start_time)).toBe(18 * 60 + 40 + 10);
    // two committed sessions of the course already: no more for that course that day
    const full = buildPlan(
      input({
        committed: [
          { day, startTime: null, durationMinutes: 20, courseId: BIO },
          { day, startTime: null, durationMinutes: 20, courseId: BIO },
        ],
      }),
    );
    expect(byDay(full.sessions).get(day)).toBeUndefined();
  });

  it('keeps every day within 4 sessions, 2 per course and 60 minutes', () => {
    const courses = [CHEM, id('c'), id('c')].map((cid, i) => course({ id: cid, name: `Course ${i}`, mastery: 10 * i, topics: [] }));
    const all = [course(), ...courses];
    const plan = buildPlan(
      input({
        courses: all,
        exams: all.map((c, i) => ({ id: id('e'), courseId: c.id, name: `Exam ${i}`, day: addDays(TODAY, 6 + i * 3) })),
        sets: all.flatMap((c) => [set('quiz', { courseId: c.id }), set('flashcards', { courseId: c.id, dueDays: [TODAY], newCards: 20 })]),
        dailyGoalMinutes: 120,
      }),
    );
    for (const [, list] of byDay(plan.sessions)) {
      expect(list.length).toBeLessThanOrEqual(4);
      const per = new Map<string, number>();
      for (const s of list) {
        per.set(s.course_id, (per.get(s.course_id) ?? 0) + 1);
        expect(s.duration_minutes).toBeLessThanOrEqual(60);
        expect(s.duration_minutes).toBeGreaterThanOrEqual(10);
        expect(s.title.length).toBeLessThanOrEqual(120);
      }
      for (const c of per.values()) expect(c).toBeLessThanOrEqual(2);
    }
    expect(plan.sessions.length).toBeLessThanOrEqual(500);
  });

  it('truncates titles to 120 characters and points sessions at the nearest exam of the course', () => {
    const long = set('flashcards', { title: 'x'.repeat(200), dueDays: [TODAY] });
    const plan = buildPlan(
      input({
        sets: [long],
        exams: [
          { id: 'e0000000-0000-4000-8000-0000000000b2', courseId: BIO, name: 'Later', day: addDays(TODAY, 20) },
          { id: 'e0000000-0000-4000-8000-0000000000b1', courseId: BIO, name: 'Sooner', day: addDays(TODAY, 9) },
        ],
      }),
    );
    const first = byDay(plan.sessions).get(TODAY)![0]!;
    expect(first.title.length).toBe(120);
    expect(first.exam_id).toBe('e0000000-0000-4000-8000-0000000000b1');
    // after the sooner exam the later one is the target
    const afterwards = byDay(plan.sessions).get(addDays(TODAY, 12))![0]!;
    expect(afterwards.exam_id).toBe('e0000000-0000-4000-8000-0000000000b2');
    expect(plan.plan.horizon_end).toBe(addDays(TODAY, 19));
    expect(plan.plan.insights.exams.map((e) => e.exam_name)).toEqual(['Sooner', 'Later']);
  });

  it('ignores exams of courses it does not know (archived)', () => {
    const plan = buildPlan(input({ courses: [], sets: [] }));
    expect(plan.sessions).toEqual([]);
    expect(plan.plan.exam_count).toBe(0);
  });
});

function clampCards(cards: number): number {
  return Math.min(25, Math.max(10, Math.ceil(0.4 * cards)));
}
