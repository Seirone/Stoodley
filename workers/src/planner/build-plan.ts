import { EMPTY_PLAN_INSIGHTS, type PlanInsights } from '@stoodley/core';
import { addDays, dayDiff, formatTime, isSunday, parseTime } from './dates';
import type { BuiltPlan, PlannedSession, PlannerCourse, PlannerExam, PlannerInput, PlannerSet, PlannerTopic, SetKind } from './types';

/**
 * Deterministic study plan (docs/product-logic.md section 5.2). Pure: the same input always gives the same output,
 * with no clock reads and no randomness (`now` is part of the input, every date in it is already local).
 */

export const ALGORITHM_VERSION = 1;
/** Days planned at most (exams further out are picked up by the nightly re-plan once they enter the window). */
export const HORIZON_DAYS = 60;
export const MAX_SESSIONS_PER_DAY = 4;
export const MAX_SESSIONS_PER_COURSE_DAY = 2;
export const MAX_SESSION_MINUTES = 60;
export const MIN_BLOCK_MINUTES = 10;
export const MAX_DAY_MINUTES = 180;
const REST_DAY_MINUTES = 15;
const EVE_SHARE = 0.6;
const MOCK_MIN = 45;
const MOCK_MAX = 60;
const GAP_MINUTES = 10;
const LATEST_END = 22 * 60;
const EARLIEST_START = 7 * 60;
const DEFAULT_REMINDER = 18 * 60;
const NEW_CARDS_PER_SESSION = 10;
const ROTATION_DAYS = 2;
const WRITTEN_TEST_WINDOW_DAYS = 10;
const PODCAST_MAX_MINUTES = 15;
const TITLE_MAX = 120;

const round5 = (n: number) => Math.round(n / 5) * 5;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function intensity(nearest: number): number {
  if (nearest <= 3) return 2.0;
  if (nearest <= 7) return 1.5;
  if (nearest <= 14) return 1.25;
  return 1.0;
}

function title(text: string): string {
  return text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1)}…` : text;
}

/** A session before start times are assigned. */
interface Draft {
  courseId: string;
  examId: string;
  setId: string | null;
  topicId: string | null;
  kind: SetKind;
  title: string;
  minutes: number;
}

interface CourseDay {
  course: PlannerCourse;
  exam: PlannerExam;
  daysLeft: number;
  weight: number;
}

export function buildPlan(input: PlannerInput): BuiltPlan {
  const goal = input.dailyGoalMinutes;
  const header = (over: Partial<BuiltPlan['plan']>): BuiltPlan['plan'] => ({
    horizon_end: null,
    exam_count: 0,
    daily_goal_minutes: goal,
    insights: { ...EMPTY_PLAN_INSIGHTS, exams: [], minutes_by_day: {}, rest_days: [], courses_without_material: [] },
    algorithm_version: ALGORITHM_VERSION,
    ...over,
  });

  const courses = new Map(input.courses.map((c) => [c.id, c]));
  const exams = input.exams
    .filter((e) => courses.has(e.courseId))
    .slice()
    .sort((a, b) => byText(a.day, b.day) || byText(a.id, b.id));
  if (exams.length === 0) return { from_day: input.today, sessions: [], plan: header({}) };

  const today = input.today;
  const lastExamDay = exams.reduce((m, e) => (e.day > m ? e.day : m), exams[0]!.day);
  const horizonEnd = lastExamDay <= today ? null : [addDays(lastExamDay, -1), addDays(today, HORIZON_DAYS - 1)].sort()[0]!;

  const setsByCourse = new Map<string, PlannerSet[]>();
  for (const s of input.sets.slice().sort((a, b) => byText(b.createdAt, a.createdAt) || byText(a.id, b.id))) {
    const list = setsByCourse.get(s.courseId) ?? [];
    list.push(s);
    setsByCourse.set(s.courseId, list);
  }
  const setsOf = (courseId: string, kind: SetKind) => (setsByCourse.get(courseId) ?? []).filter((s) => s.kind === kind);

  // Mutable plan state, advanced day by day.
  const lastTopicDay = new Map<string, string>();
  const lastSetDay = new Map<string, string>();
  const reviewedThrough = new Map<string, string>();
  const newLeft = new Map<string, number>(input.sets.map((s) => [s.id, s.newCards]));
  const coursesWithoutMaterial = new Set<string>();

  const committedByDay = new Map<string, PlannerInput['committed']>();
  for (const c of input.committed) {
    const list = committedByDay.get(c.day) ?? [];
    list.push(c);
    committedByDay.set(c.day, list);
  }

  const sessions: PlannedSession[] = [];
  const topicDays = new Map<string, string>(); // topic id -> first day it is planned
  const restDays: string[] = [];
  const minutesByDay: Record<string, number> = {};

  const dueCount = (set: PlannerSet, day: string) => {
    const from = reviewedThrough.get(set.id) ?? '';
    return set.dueDays.reduce((n, d) => (d <= day && d > from ? n + 1 : n), 0);
  };
  const recentlyPlanned = (map: Map<string, string>, key: string, day: string) => {
    const last = map.get(key);
    return last !== undefined && dayDiff(day, last) <= ROTATION_DAYS;
  };
  const fit = (ideal: number, budget: number) => {
    const m = Math.min(ideal, budget, MAX_SESSION_MINUTES);
    return budget - m < MIN_BLOCK_MINUTES ? Math.min(budget, MAX_SESSION_MINUTES) : m;
  };

  /** Flashcards: the set with the most cards to review. `dueOnly` (rest days) ignores new cards. */
  function pickFlashcards(cd: CourseDay, day: string, budget: number, dueOnly: boolean): Draft | null {
    let best: { set: PlannerSet; cards: number } | null = null;
    for (const set of setsOf(cd.course.id, 'flashcards')) {
      const due = dueCount(set, day);
      const fresh = dueOnly ? 0 : Math.min(NEW_CARDS_PER_SESSION, newLeft.get(set.id) ?? 0);
      // new cards alone only start a deck now and then, so they never crowd out quizzes and lessons every day
      if (due === 0 && (fresh === 0 || recentlyPlanned(lastSetDay, set.id, day))) continue;
      const cards = due + fresh;
      if (!best || cards > best.cards) best = { set, cards };
    }
    if (!best) return null;
    const { set, cards } = best;
    reviewedThrough.set(set.id, day);
    newLeft.set(set.id, (newLeft.get(set.id) ?? 0) - Math.min(NEW_CARDS_PER_SESSION, newLeft.get(set.id) ?? 0));
    lastSetDay.set(set.id, day);
    const ideal = clamp(Math.ceil(0.4 * cards), 10, 25);
    return draft(cd, set, null, 'flashcards', `Flashcards · ${set.title}`, dueOnly ? Math.min(ideal, budget) : fit(ideal, budget));
  }

  function draft(cd: CourseDay, set: PlannerSet | null, topic: PlannerTopic | null, kind: SetKind, text: string, minutes: number): Draft {
    return { courseId: cd.course.id, examId: cd.exam.id, setId: set?.id ?? null, topicId: topic?.id ?? null, kind, title: title(text), minutes };
  }

  /** Least recently planned first, then the newest set. */
  function rotate(candidates: PlannerSet[]): PlannerSet | undefined {
    return candidates
      .slice()
      .sort((a, b) => byText(lastSetDay.get(a.id) ?? '', lastSetDay.get(b.id) ?? '') || byText(b.createdAt, a.createdAt) || byText(a.id, b.id))[0];
  }

  /** First match for one topic (or, with `topic = null`, for the course as a whole). */
  function matchTopic(cd: CourseDay, topic: PlannerTopic | null, day: string, budget: number): Draft | null {
    const covers = (s: PlannerSet) => topic === null || s.topicIds.includes(topic.id);
    const label = (s: PlannerSet) => topic?.name ?? s.title;
    const use = (set: PlannerSet, kind: SetKind, text: string, ideal: number): Draft => {
      lastSetDay.set(set.id, day);
      if (topic) lastTopicDay.set(topic.id, day);
      return draft(cd, set, topic, kind, text, fit(ideal, budget));
    };

    const quiz = rotate(setsOf(cd.course.id, 'quiz').filter(covers));
    if (quiz) return use(quiz, 'quiz', `Quiz · ${label(quiz)}`, 25);

    const lesson = rotate(setsOf(cd.course.id, 'lesson').filter((s) => s.unfinishedParts > 0));
    if (lesson) return use(lesson, 'lesson', `Lesson · ${lesson.title}`, 30);

    if (cd.daysLeft <= WRITTEN_TEST_WINDOW_DAYS) {
      const test = rotate(setsOf(cd.course.id, 'written_test').filter(covers));
      if (test) return use(test, 'written_test', `Written test · ${label(test)}`, 40);
    }

    const notes = rotate(setsOf(cd.course.id, 'notes'));
    if (notes) return use(notes, 'notes', `Notes review · ${topic?.name ?? notes.title}`, 20);

    const podcast = rotate(setsOf(cd.course.id, 'podcast').filter((s) => s.podcastMinutes !== null && s.podcastMinutes <= PODCAST_MAX_MINUTES));
    if (podcast) return use(podcast, 'podcast', `Podcast · ${podcast.title}`, podcast.podcastMinutes ?? 15);
    return null;
  }

  /** Weakest topic first, skipping topics planned in the previous 2 days (unless nothing else is left). */
  function pickStudy(cd: CourseDay, day: string, budget: number): Draft | null {
    const topics = cd.course.topics.slice().sort((a, b) => a.mastery - b.mastery || byText(a.name, b.name) || byText(a.id, b.id));
    for (const respectRotation of [true, false]) {
      for (const topic of topics) {
        if (respectRotation && recentlyPlanned(lastTopicDay, topic.id, day)) continue;
        const hit = matchTopic(cd, topic, day, budget);
        if (hit) return hit;
      }
    }
    return matchTopic(cd, null, day, budget);
  }

  function fallback(cd: CourseDay): Draft {
    if ((setsByCourse.get(cd.course.id) ?? []).length === 0) coursesWithoutMaterial.add(cd.course.id);
    return draft(cd, null, null, 'notes', `Review notes · ${cd.course.name}`, 0);
  }

  function mockSet(courseId: string): PlannerSet | undefined {
    return setsOf(courseId, 'written_test')[0] ?? setsOf(courseId, 'quiz')[0];
  }

  /** Split the day's minutes over the courses: weights, exam-eve floor, 5-minute blocks, 10-minute minimum. */
  function allocate(capacity: number, list: CourseDay[]): Map<string, number> {
    const out = new Map<string, number>(list.map((c) => [c.course.id, 0]));
    const units = Math.floor(capacity / 5);
    if (units < MIN_BLOCK_MINUTES / 5 || list.length === 0) return out;

    const total = list.reduce((s, c) => s + c.weight, 0);
    const eve = list.filter((c) => c.daysLeft === 1);
    const rest = list.filter((c) => c.daysLeft !== 1);
    let shares = list.map((c) => c.weight / total);
    if (eve.length > 0) {
      const eveTotal = eve.reduce((s, c) => s + c.weight, 0);
      const restTotal = rest.reduce((s, c) => s + c.weight, 0);
      const floor = rest.length === 0 ? 1 : Math.min(1, EVE_SHARE * eve.length);
      if (eveTotal / total < floor) {
        shares = list.map((c) => (c.daysLeft === 1 ? (floor * c.weight) / eveTotal : ((1 - floor) * c.weight) / restTotal));
      }
    }

    // largest remainder, in 5-minute units; a lone exam-eve course is rounded up so it never ends below its 60%
    const raw = shares.map((s) => s * units);
    const roundUp = eve.length === 1 && rest.length > 0 && shares[list.indexOf(eve[0]!)]! >= EVE_SHARE - 1e-9;
    const base = raw.map((r, i) => (roundUp && list[i]!.daysLeft === 1 ? Math.min(units, Math.ceil(r - 1e-9)) : Math.floor(r)));
    let left = units - base.reduce((s, n) => s + n, 0);
    const order = raw
      .map((r, i) => ({ i, frac: roundUp && list[i]!.daysLeft === 1 ? -1 : r - Math.floor(r) }))
      .sort((a, b) => b.frac - a.frac || a.i - b.i);
    for (const { i } of order) {
      if (left <= 0) break;
      base[i]! += 1;
      left--;
    }
    const minutes = base.map((u) => u * 5);

    // blocks under 10 minutes go to the heaviest course
    const heaviest = shares.reduce((best, s, i) => (s > shares[best]! ? i : best), 0);
    minutes.forEach((m, i) => {
      if (m > 0 && m < MIN_BLOCK_MINUTES && i !== heaviest) {
        minutes[heaviest]! += m;
        minutes[i] = 0;
      }
    });
    if (minutes[heaviest]! > 0 && minutes[heaviest]! < MIN_BLOCK_MINUTES) minutes[heaviest] = 0;

    // at most 2 sessions of 60 minutes per course: the excess moves to courses with room, the rest is dropped
    const cap = MAX_SESSIONS_PER_COURSE_DAY * MAX_SESSION_MINUTES;
    let excess = 0;
    minutes.forEach((m, i) => {
      if (m > cap) {
        excess += m - cap;
        minutes[i] = cap;
      }
    });
    for (const { i } of shares.map((s, i) => ({ i, s })).sort((a, b) => b.s - a.s || a.i - b.i)) {
      if (excess <= 0) break;
      if (minutes[i]! === 0) continue;
      const add = Math.min(excess, cap - minutes[i]!);
      minutes[i]! += add;
      excess -= add;
    }
    list.forEach((c, i) => out.set(c.course.id, minutes[i]!));
    return out;
  }

  const horizonDays = horizonEnd === null ? 0 : dayDiff(horizonEnd, today) + 1;
  for (let n = 0; n < horizonDays; n++) {
    const day = addDays(today, n);
    const upcoming = exams.filter((e) => e.day > day);
    if (upcoming.length === 0) break;
    const nearest = dayDiff(upcoming[0]!.day, day);

    // each course's nearest exam after `day`
    const perCourse = new Map<string, PlannerExam>();
    for (const e of upcoming) if (!perCourse.has(e.courseId)) perCourse.set(e.courseId, e);
    const list: CourseDay[] = [...perCourse.values()]
      .map((exam) => {
        const course = courses.get(exam.courseId)!;
        const daysLeft = dayDiff(exam.day, day);
        const mastery = clamp(Number(course.mastery) || 0, 0, 100);
        return { course, exam, daysLeft, weight: (1.2 - mastery / 100) / Math.sqrt(daysLeft) };
      })
      .sort((a, b) => b.weight - a.weight || byText(a.course.name, b.course.name) || byText(a.course.id, b.course.id));

    const committed = committedByDay.get(day) ?? [];
    const committedMinutes = committed.reduce((s, c) => s + c.durationMinutes, 0);
    const dayCount = { n: committed.length };
    const courseCount = new Map<string, number>();
    for (const c of committed) courseCount.set(c.courseId, (courseCount.get(c.courseId) ?? 0) + 1);
    const canAdd = (courseId: string) => dayCount.n < MAX_SESSIONS_PER_DAY && (courseCount.get(courseId) ?? 0) < MAX_SESSIONS_PER_COURSE_DAY;
    const drafts: Draft[] = [];
    const add = (d: Draft) => {
      drafts.push(d);
      dayCount.n++;
      courseCount.set(d.courseId, (courseCount.get(d.courseId) ?? 0) + 1);
    };

    const planned = Math.min(round5(goal * intensity(nearest)), MAX_DAY_MINUTES);
    let capacity = Math.max(0, planned - committedMinutes);
    const rest = isSunday(day) && nearest > 3;

    if (rest) {
      restDays.push(day);
      capacity = Math.min(capacity, REST_DAY_MINUTES);
      let budget = capacity;
      for (const cd of list) {
        if (budget < MIN_BLOCK_MINUTES || !canAdd(cd.course.id)) continue;
        const d = pickFlashcards(cd, day, budget, true);
        if (d) {
          add(d);
          budget -= d.minutes;
        }
      }
      if (drafts.length === 0 && capacity >= MIN_BLOCK_MINUTES && canAdd(list[0]!.course.id)) {
        const cd = list[0]!;
        add(draft(cd, null, null, 'notes', 'Rest day · Light review', capacity));
      }
    } else {
      const budgets = allocate(capacity, list);
      for (const cd of list) {
        let budget = budgets.get(cd.course.id) ?? 0;

        // D-3: full mock exam, first in the course's block, allowed to exceed the day's capacity
        if (cd.daysLeft === 3 && canAdd(cd.course.id)) {
          const set = mockSet(cd.course.id);
          if (set) {
            const minutes = clamp(round5(budget), MOCK_MIN, MOCK_MAX);
            lastSetDay.set(set.id, day);
            add(draft(cd, set, null, set.kind, 'Full mock exam', minutes));
            budget = Math.max(0, budget - minutes);
          }
        }

        while (budget >= MIN_BLOCK_MINUTES && canAdd(cd.course.id)) {
          let d = pickFlashcards(cd, day, budget, false) ?? pickStudy(cd, day, budget);
          if (!d) {
            d = fallback(cd);
            d.minutes = Math.min(budget, MAX_SESSION_MINUTES);
          } else if (d.kind !== 'flashcards') {
            // never leave more than the remaining session slots can hold: the last slot takes the rest of the block
            const slotsAfter = Math.min(MAX_SESSIONS_PER_COURSE_DAY - (courseCount.get(cd.course.id) ?? 0), MAX_SESSIONS_PER_DAY - dayCount.n) - 1;
            d.minutes = Math.max(d.minutes, Math.min(MAX_SESSION_MINUTES, budget - MAX_SESSION_MINUTES * slotsAfter));
          }
          add(d);
          budget -= d.minutes;
        }
      }
    }

    if (drafts.length === 0) continue;

    // start times: after the reminder (or the last committed session), 10-minute gaps, nothing after 22:00
    const reminder = parseTime(input.reminderTime) ?? DEFAULT_REMINDER;
    const committedEnd = committed.reduce((m, c) => {
      const start = parseTime(c.startTime);
      return start === null ? m : Math.max(m, start + c.durationMinutes);
    }, -1);
    let start = committedEnd >= 0 ? Math.max(reminder, committedEnd + GAP_MINUTES) : reminder;
    // today: never schedule into the past (a re-plan at 21:00 must not create 18:00 sessions)
    const floor = day === today && input.nowMinutes !== undefined ? Math.ceil(input.nowMinutes / 5) * 5 : 0;
    start = Math.max(start, floor);
    const spanOf = () => drafts.reduce((s, d) => s + d.minutes, 0) + GAP_MINUTES * (drafts.length - 1);
    if (floor > 0) while (drafts.length > 0 && start + spanOf() > LATEST_END) drafts.pop();
    if (drafts.length === 0) continue;
    const span = spanOf();
    if (start + span > LATEST_END) start = Math.max(EARLIEST_START, LATEST_END - span);

    for (const d of drafts) {
      sessions.push({
        course_id: d.courseId,
        study_set_id: d.setId,
        exam_id: d.examId,
        day,
        start_time: formatTime(start),
        kind: d.kind,
        title: d.title,
        duration_minutes: d.minutes,
      });
      if (d.topicId && !topicDays.has(d.topicId)) topicDays.set(d.topicId, day);
      minutesByDay[day] = (minutesByDay[day] ?? 0) + d.minutes;
      start += d.minutes + GAP_MINUTES;
    }
  }

  return {
    from_day: today,
    sessions,
    plan: header({
      horizon_end: horizonDays > 0 ? horizonEnd : null,
      exam_count: exams.length,
      insights: insightsFor(input, exams, courses, topicDays, restDays, minutesByDay, coursesWithoutMaterial),
    }),
  };
}

function insightsFor(
  input: PlannerInput,
  exams: PlannerExam[],
  courses: Map<string, PlannerCourse>,
  topicDays: Map<string, string>,
  restDays: string[],
  minutesByDay: Record<string, number>,
  withoutMaterial: Set<string>,
): PlanInsights {
  // weakest topic across the courses with an exam that the plan actually schedules
  const examCourses = new Set(exams.map((e) => e.courseId));
  const topics = [...examCourses]
    .flatMap((id) => (courses.get(id)?.topics ?? []).map((t) => ({ topic: t, courseId: id })))
    .sort((a, b) => a.topic.mastery - b.topic.mastery || byText(a.topic.name, b.topic.name) || byText(a.topic.id, b.topic.id));
  const weakest = topics.find((t) => topicDays.has(t.topic.id));

  return {
    exams: exams.map((e) => ({
      exam_id: e.id,
      course_id: e.courseId,
      course_name: courses.get(e.courseId)!.name,
      exam_name: e.name,
      day: e.day,
      days_left: dayDiff(e.day, input.today),
    })),
    weakest_topic: weakest
      ? {
          topic_id: weakest.topic.id,
          name: weakest.topic.name,
          course_id: weakest.courseId,
          mastery: weakest.topic.mastery,
          day: topicDays.get(weakest.topic.id)!,
        }
      : null,
    minutes_by_day: Object.fromEntries(Object.entries(minutesByDay).sort(([a], [b]) => byText(a, b))),
    rest_days: restDays,
    courses_without_material: [...withoutMaterial].sort(byText),
  };
}
