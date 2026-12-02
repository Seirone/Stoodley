import { task } from '@trigger.dev/sdk';
import { gradeAnswerJob } from '../grading/grade-answer';
import { TASK_IDS } from '../lib/contracts';
import { adminDb, workerDeps } from '../lib/deps';
import type { JobPayload } from '../lib/jobs';
import { TASK_CONCURRENCY, TASK_MACHINES } from '../lib/trigger/limits';
import { onJobFailureWith, runJob } from '../lib/trigger/run-job';

export const gradeTestAnswer = task({
  id: TASK_IDS.gradeTestAnswer,
  concurrency: TASK_CONCURRENCY.grade,
  machine: TASK_MACHINES.grade,
  onFailure: onJobFailureWith(adminDb),
  run: (payload: JobPayload, { ctx }) =>
    runJob({ kind: 'grade_test_answer', jobId: payload.jobId, ctx, db: workerDeps().db }, (job) => gradeAnswerJob(workerDeps(), job)),
});
