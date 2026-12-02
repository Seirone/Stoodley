import type { PlanInsights } from '@stoodley/core';

export type SetKind = 'notes' | 'flashcards' | 'quiz' | 'written_test' | 'lesson' | 'podcast';

/** Everything the planner reads for one learner. Plain data: `buildPlan` never touches the clock or the network. */
export interface PlannerInput {
  userId: string;
  /** The instant the plan is built for (ISO). Informational: all dates below are already local. */
  now: string;
  timezone: string;
  dailyGoalMinutes: number;
  /** "HH:MM" or "HH:MM:SS" (profiles.daily_reminder_time). */
  reminderTime: string;
  /** Local date of `now` ("YYYY-MM-DD"). */
  today: string;
  /** Local minutes since midnight of `now`. Today's sessions never start before it. Absent = no restriction. */
  nowMinutes?: number;
  /** Upcoming planner exams of non-archived courses, any order. */
  exams: PlannerExam[];
  courses: PlannerCourse[];
  /** Ready study sets of the courses above. */
  sets: PlannerSet[];
  /** Sessions the plan must not touch (manual or done) with day >= today. */
  committed: CommittedSession[];
}

export interface PlannerExam {
  id: string;
  courseId: string;
  name: string;
  /** Local date of starts_at. */
  day: string;
}

export interface PlannerCourse {
  id: string;
  name: string;
  /** 0-100 */
  mastery: number;
  topics: PlannerTopic[];
}

export interface PlannerTopic {
  id: string;
  name: string;
  /** 0-100 */
  mastery: number;
}

export interface PlannerSet {
  id: string;
  courseId: string;
  kind: SetKind;
  title: string;
  /** ISO */
  createdAt: string;
  /** Topics covered (flashcards / quiz / written_test questions). */
  topicIds: string[];
  /** Flashcards: local due days of cards that are not new (state <> 0). */
  dueDays: string[];
  /** Flashcards: cards never studied (state = 0). */
  newCards: number;
  /** Lesson: parts without completed_at. */
  unfinishedParts: number;
  /** Podcast: length in whole minutes (null = unknown). */
  podcastMinutes: number | null;
}

export interface CommittedSession {
  day: string;
  /** "HH:MM[:SS]" or null (any time). */
  startTime: string | null;
  durationMinutes: number;
  courseId: string;
}

/** One row for planner_replace_sessions(p_sessions). */
export interface PlannedSession {
  course_id: string;
  study_set_id: string | null;
  exam_id: string;
  day: string;
  start_time: string;
  kind: SetKind;
  title: string;
  duration_minutes: number;
}

/** p_plan for planner_replace_sessions. */
export interface PlanHeader {
  horizon_end: string | null;
  exam_count: number;
  daily_goal_minutes: number;
  insights: PlanInsights;
  algorithm_version: number;
}

export interface BuiltPlan {
  /** First local day the plan covers (replaces generated sessions from this day on). */
  from_day: string;
  sessions: PlannedSession[];
  plan: PlanHeader;
}
