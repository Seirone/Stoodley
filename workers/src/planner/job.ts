import type { Json } from '@stoodley/core';
import type { AdminClient } from '../lib/supabase';
import type { JobHandle } from '../lib/jobs';
import { buildPlan } from './build-plan';
import { loadPlannerInput } from './load-input';
import type { BuiltPlan } from './types';

/** Swap the learner's future generated sessions for the new plan (one transaction in SQL, service role only). */
export async function persistPlan(db: AdminClient, userId: string, built: BuiltPlan): Promise<number> {
  const { data, error } = await db.rpc('planner_replace_sessions', {
    p_user_id: userId,
    p_from_day: built.from_day,
    p_sessions: built.sessions as unknown as Json,
    p_plan: built.plan as unknown as Json,
  });
  if (error) throw new Error(`planner_replace_sessions failed: ${error.message}`);
  return typeof data === 'number' ? data : built.sessions.length;
}

/**
 * generate_plan (docs/product-logic.md 5.3): load -> build -> replace. No Claude, no network beyond Supabase.
 * Every run re-plans all of the learner's upcoming exams; `job.input` (exam_id, reason) is informational.
 * With no upcoming exam an empty plan is written so old generated sessions disappear.
 */
export async function generatePlanJob(deps: { db: AdminClient; now?: () => Date }, job: JobHandle<'generate_plan'>): Promise<Json> {
  const now = (deps.now ?? (() => new Date()))();
  await job.progress(10, 'Reading your courses');
  const input = await loadPlannerInput(deps.db, job.userId, now);
  await job.progress(40, 'Building your plan');
  const built = buildPlan(input);
  await job.progress(70, 'Saving your plan');
  const sessions = await persistPlan(deps.db, job.userId, built);
  return {
    sessions,
    from_day: built.from_day,
    horizon_end: built.plan.horizon_end,
    exams: built.plan.exam_count,
    algorithm_version: built.plan.algorithm_version,
  };
}
