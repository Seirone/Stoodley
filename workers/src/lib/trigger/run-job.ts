import { AbortTaskRunError, logger } from '@trigger.dev/sdk';
import type { Json } from '@stoodley/core';
import { claimJob, failJobById, type JobHandle, type JobKind } from '../jobs';
import { errorCodeOf, errorMessageOf, isRetryable } from '../errors';
import type { AdminClient } from '../supabase';

/** Matches trigger.config.ts retries.default.maxAttempts. */
export const DEFAULT_MAX_ATTEMPTS = 3;

export interface RunJobContext {
  run: { id: string; maxAttempts?: number };
  attempt: { number: number };
}

export type RunJobResult = { jobId: string; skipped: null | 'not_found' | 'finished' | 'running_elsewhere' };

/**
 * Wrap a task's work in the jobs contract. Use it as the whole body of every job task:
 *
 *   export const gradeTestAnswer = task({
 *     id: TASK_IDS.gradeTestAnswer,
 *     concurrency: TASK_CONCURRENCY.grade,
 *     onFailure: onJobFailure,
 *     run: (payload: JobPayload, { ctx }) =>
 *       runJob({ kind: 'grade_test_answer', jobId: payload.jobId, ctx, db: deps().db }, (job) => grade(deps(), job)),
 *   });
 *
 * - claims the job (skips quietly when it is gone, finished or running elsewhere);
 * - on success marks it succeeded with the handler's return value as `jobs.output`;
 * - permanent errors (JobError retryable=false, refusals, 4xx) fail the job + target and stop retries;
 * - transient errors are rethrown for Trigger.dev to retry; the last attempt fails the job + target.
 */
export async function runJob<K extends JobKind>(
  args: { kind: K; jobId: string; ctx: RunJobContext; db: AdminClient },
  handler: (job: JobHandle<K>) => Promise<Json>,
): Promise<RunJobResult> {
  const claim = await claimJob(args.db, args.jobId, args.kind, { runId: args.ctx.run.id });
  if (claim.status === 'skip') {
    logger.info('job skipped', { jobId: args.jobId, reason: claim.reason });
    return { jobId: args.jobId, skipped: claim.reason };
  }
  const job = claim.job;
  try {
    const output = await handler(job);
    // The work is done and paid for: a failed status write must not re-run the whole handler.
    await completeWithRetry(job, output);
    return { jobId: args.jobId, skipped: null };
  } catch (err) {
    const retryable = isRetryable(err);
    const lastAttempt = args.ctx.attempt.number >= (args.ctx.run.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
    logger.error('job attempt failed', {
      jobId: args.jobId,
      code: errorCodeOf(err),
      message: errorMessageOf(err, 500),
      retryable,
      attempt: args.ctx.attempt.number,
    });
    if (!retryable || lastAttempt) {
      await job.fail(err);
      if (!retryable) throw new AbortTaskRunError(`${errorCodeOf(err)}: ${errorMessageOf(err, 500)}`);
      throw err;
    }
    await job.progress(job.row.progress, 'Hit a snag, retrying', { force: true }).catch(() => undefined);
    throw err;
  }
}

const COMPLETE_ATTEMPTS = 4;

/** job.complete() with its own short retries (exported for tests; `delayMs` is 0 in tests). */
export async function completeWithRetry(job: Pick<JobHandle<JobKind>, 'complete'>, output: Json, delayMs = 500): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await job.complete(output);
      return;
    } catch (err) {
      if (i >= COMPLETE_ATTEMPTS) throw err;
      await new Promise((resolve) => setTimeout(resolve, delayMs * i));
    }
  }
}

/**
 * `onFailure` hook for every job task: covers crashes the run body could not handle (OOM, maxDuration).
 * Idempotent: does nothing when the job is already terminal.
 */
export function onJobFailureWith(getDb: () => AdminClient) {
  return async ({ payload, error }: { payload: unknown; error: unknown }): Promise<void> => {
    const jobId = (payload as { jobId?: unknown } | null)?.jobId;
    if (typeof jobId !== 'string') return;
    await failJobById(getDb(), jobId, error);
  };
}
