import { task } from '@trigger.dev/sdk';
import { processMaterialJob } from '../ingest/process-material';
import { adminDb, workerDeps } from '../lib/deps';
import type { JobPayload } from '../lib/jobs';
import { TASK_IDS } from '../lib/contracts';
import { TASK_CONCURRENCY, TASK_MACHINES } from '../lib/trigger/limits';
import { onJobFailureWith, runJob } from '../lib/trigger/run-job';

/** Extraction, chunking, embeddings and topics for one material (docs/ai-pipeline.md 5.1). */
export const processMaterial = task({
  id: TASK_IDS.processMaterial,
  concurrency: TASK_CONCURRENCY.processMaterial,
  machine: TASK_MACHINES.processMaterial,
  onFailure: onJobFailureWith(adminDb),
  run: (payload: JobPayload, { ctx }) =>
    runJob({ kind: 'process_material', jobId: payload.jobId, ctx, db: workerDeps().db }, (job) => processMaterialJob(workerDeps(), job)),
});
