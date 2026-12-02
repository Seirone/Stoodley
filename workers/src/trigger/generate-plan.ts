import { task } from '@trigger.dev/sdk';
import { TASK_IDS } from '../lib/contracts';
import { adminDb } from '../lib/deps';
import type { JobPayload } from '../lib/jobs';
import { TASK_CONCURRENCY, TASK_MACHINES } from '../lib/trigger/limits';
import { onJobFailureWith, runJob } from '../lib/trigger/run-job';
import { generatePlanJob } from '../planner/job';

/** Deterministic planner (docs/product-logic.md section 5): no Claude, so adminDb() only (no AI keys needed). */
export const generatePlan = task({
  id: TASK_IDS.generatePlan,
  concurrency: TASK_CONCURRENCY.plan,
  machine: TASK_MACHINES.plan,
  onFailure: onJobFailureWith(adminDb),
  run: (payload: JobPayload, { ctx }) =>
    runJob({ kind: 'generate_plan', jobId: payload.jobId, ctx, db: adminDb() }, (job) => generatePlanJob({ db: adminDb() }, job)),
});
