import { task } from '@trigger.dev/sdk';
import { generateStudySetJob } from '../generators/generate-study-set';
import { TASK_IDS } from '../lib/contracts';
import { adminDb, workerDeps } from '../lib/deps';
import type { JobPayload } from '../lib/jobs';
import { TASK_CONCURRENCY, TASK_MACHINES } from '../lib/trigger/limits';
import { onJobFailureWith, runJob } from '../lib/trigger/run-job';

/** Notes, flashcards, quizzes, written tests and lessons. Podcasts go to generate-podcast. */
export const generateStudySet = task({
  id: TASK_IDS.generateStudySet,
  concurrency: TASK_CONCURRENCY.generate,
  machine: TASK_MACHINES.generate,
  onFailure: onJobFailureWith(adminDb),
  run: (payload: JobPayload, { ctx }) =>
    runJob({ kind: 'generate_study_set', jobId: payload.jobId, ctx, db: workerDeps().db }, (job) => generateStudySetJob(workerDeps(), job)),
});
