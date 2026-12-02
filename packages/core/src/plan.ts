import type { StudyPlanRow } from './types';

/**
 * Study planner contract (docs/product-logic.md section 5). FROZEN by the architect.
 * The generate-plan worker writes `study_sessions` (is_generated = true) and one `study_plans` row per learner.
 */

/** Why a re-plan was queued (jobs.input.reason for generate_plan). Absent = exam insert / update trigger. */
export const REPLAN_REASONS = ['manual', 'daily', 'exam_deleted', 'settings_changed', 'course_changed'] as const;
export type ReplanReason = (typeof REPLAN_REASONS)[number];

/** `study_plans.insights`: the planner header and the "Weakest topic ... Added to Friday." line. */
export interface PlanInsights {
  /** Exams the plan counts down to, soonest first. */
  exams: { exam_id: string; course_id: string; course_name: string; exam_name: string; day: string; days_left: number }[];
  /** Weakest topic across planned courses and the first day the plan schedules it. */
  weakest_topic: { topic_id: string; name: string; course_id: string; mastery: number; day: string } | null;
  /** Minutes planned per local day (YYYY-MM-DD), for the week strip. */
  minutes_by_day: Record<string, number>;
  /** Days with only light review (rest days). */
  rest_days: string[];
  /** Courses with an upcoming exam but no ready study set: the plan can only suggest "Review notes". */
  courses_without_material: string[];
}

export type StudyPlan = Omit<StudyPlanRow, 'insights'> & { insights: PlanInsights };

/** The empty plan (no upcoming exam with "Add to study planner"). */
export const EMPTY_PLAN_INSIGHTS: PlanInsights = {
  exams: [],
  weakest_topic: null,
  minutes_by_day: {},
  rest_days: [],
  courses_without_material: [],
};
