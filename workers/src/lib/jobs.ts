import { z } from 'zod';
import type { Database, Json, Tables } from '@stoodley/core';
import type { AdminClient } from './supabase';
import { errorCodeOf, errorMessageOf, permanent, type JobErrorCode } from './errors';

/**
 * The jobs contract (docs/database.md section 2.11), implemented once for every worker:
 *   claim   -> status 'running', started_at, attempts + 1, trigger_run_id; target row marked running
 *   progress-> progress / stage (monotonic, throttled), mirrored on materials.progress
 *   complete-> status 'succeeded', output, progress 100, finished_at  (the worker writes the target's success itself)
 *   fail    -> status 'failed', error, finished_at; target row marked failed with the stable error code
 * No DB function is needed: claims use the row's updated_at as an optimistic-concurrency token.
 */

export type JobKind = Database['public']['Enums']['job_kind'];
export type JobRow = Tables<'jobs'>;

const uuid = z.uuid();

/** `jobs.input` per kind, as written by the RPCs. Workers must not trust ids in `settings`. */
export const jobInputSchemas = {
  // title_from_source: link materials created without a title (create_link_material); the worker sets the YouTube title.
  process_material: z.object({ material_id: uuid, title_from_source: z.boolean().optional() }),
  generate_study_set: z.object({
    study_set_id: uuid,
    kind: z.enum(['notes', 'flashcards', 'quiz', 'written_test', 'lesson', 'podcast']),
    material_ids: z.array(uuid),
    settings: z.record(z.string(), z.unknown()).default({}),
  }),
  grade_test_answer: z.object({ test_answer_id: uuid }),
  tutor_reply: z.object({ thread_id: uuid, user_message_id: uuid, assistant_message_id: uuid }),
  // Every planner run re-plans ALL of the learner's upcoming exams; exam_id / reason are informational
  // (docs/product-logic.md section 5). exam_id is null for re-plans not caused by one exam.
  generate_plan: z.object({
    exam_id: uuid.nullable().optional(),
    // 'manual' | 'daily' | 'exam_deleted' | 'settings_changed' | 'course_changed' (absent = exam insert/update trigger).
    // Lenient on purpose: an unknown reason must never fail a re-plan.
    reason: z.string().max(40).optional(),
  }),
} as const satisfies Record<JobKind, z.ZodType>;

export type JobInput<K extends JobKind> = z.infer<(typeof jobInputSchemas)[K]>;

/** Payload of every Trigger.dev task: the job row id only. Everything else is read from the DB. */
export const jobPayloadSchema = z.object({ jobId: uuid });
export type JobPayload = z.infer<typeof jobPayloadSchema>;

/** A claim older than this with no progress is considered abandoned and may be taken over. */
export const STALE_RUNNING_MS = 15 * 60 * 1000;
const PROGRESS_THROTTLE_MS = 1000;

export type ClaimResult<K extends JobKind> =
  | { status: 'claimed'; job: JobHandle<K> }
  | { status: 'skip'; reason: 'not_found' | 'finished' | 'running_elsewhere' };

/**
 * Claim a job for this run. Returns `skip` (do nothing, succeed the run) when the job is gone
 * (learner deleted the material / study set: the job row cascades), already finished, or actively
 * running in another run.
 */
export async function claimJob<K extends JobKind>(
  db: AdminClient,
  jobId: string,
  kind: K,
  opts: { runId?: string | null; now?: () => Date } = {},
): Promise<ClaimResult<K>> {
  const now = opts.now ?? (() => new Date());
  for (let tries = 0; tries < 3; tries++) {
    const { data: row, error } = await db.from('jobs').select('*').eq('id', jobId).maybeSingle();
    if (error) throw new Error(`load job ${jobId}: ${error.message}`);
    if (!row) return { status: 'skip', reason: 'not_found' };
    if (row.kind !== kind) throw permanent('internal_error', `job ${jobId} is ${row.kind}, not ${kind}`);
    if (row.status === 'succeeded' || row.status === 'failed' || row.status === 'canceled') {
      return { status: 'skip', reason: 'finished' };
    }
    if (
      row.status === 'running' &&
      row.trigger_run_id &&
      opts.runId &&
      row.trigger_run_id !== opts.runId &&
      now().getTime() - new Date(row.updated_at).getTime() < STALE_RUNNING_MS
    ) {
      return { status: 'skip', reason: 'running_elsewhere' };
    }

    const input = jobInputSchemas[kind].safeParse(row.input);
    if (!input.success) {
      const handle = new JobHandle<K>(db, row, {} as JobInput<K>, now);
      await handle.fail(permanent('invalid_settings', `bad job input: ${input.error.message.slice(0, 300)}`));
      return { status: 'skip', reason: 'finished' };
    }

    const startedAt = row.started_at ?? now().toISOString();
    const { data: claimed, error: updateError } = await db
      .from('jobs')
      .update({
        status: 'running',
        started_at: startedAt,
        attempts: row.attempts + 1,
        trigger_run_id: opts.runId ?? row.trigger_run_id,
        error: null,
        stage: row.attempts > 0 ? 'Retrying' : 'Starting',
      })
      .eq('id', jobId)
      .eq('updated_at', row.updated_at) // optimistic lock: someone else touched it -> re-read
      .select('*')
      .maybeSingle();
    if (updateError) throw new Error(`claim job ${jobId}: ${updateError.message}`);
    if (!claimed) continue;

    const handle = new JobHandle<K>(db, claimed, input.data as JobInput<K>, now);
    await handle.markTargetRunning();
    return { status: 'claimed', job: handle };
  }
  return { status: 'skip', reason: 'running_elsewhere' };
}

export class JobHandle<K extends JobKind> {
  private lastProgress: number;
  private lastWrite = 0;

  constructor(
    private readonly db: AdminClient,
    public readonly row: JobRow,
    public readonly input: JobInput<K>,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.lastProgress = row.progress;
  }

  get id(): string {
    return this.row.id;
  }
  get userId(): string {
    return this.row.user_id;
  }
  get kind(): K {
    return this.row.kind as K;
  }

  /**
   * Report progress (0-100, monotonic) and a short learner-facing stage ("Writing flashcards").
   * Throttled to one write per second unless `force`. Mirrors materials.progress for process_material.
   */
  async progress(progress: number, stage?: string, opts: { force?: boolean } = {}): Promise<void> {
    const value = Math.max(this.lastProgress, Math.min(99, Math.round(progress)));
    const t = this.now().getTime();
    if (!opts.force && t - this.lastWrite < PROGRESS_THROTTLE_MS && value - this.lastProgress < 10) return;
    this.lastProgress = value;
    this.lastWrite = t;
    const patch: { progress: number; stage?: string } = { progress: value };
    if (stage !== undefined) patch.stage = stage.slice(0, 120);
    await this.db.from('jobs').update(patch).eq('id', this.id);
    if (this.kind === 'process_material' && this.row.material_id) {
      await this.db.from('materials').update({ progress: value }).eq('id', this.row.material_id);
    }
  }

  /** Save intermediate results in jobs.output so a retry of this job can skip paid work (replaced by complete()). */
  async checkpoint(output: Json): Promise<void> {
    const { error } = await this.db.from('jobs').update({ output }).eq('id', this.id).eq('status', 'running');
    if (error) throw new Error(`checkpoint job ${this.id}: ${error.message}`);
  }

  /** Mark the job succeeded. The worker has already written its results and the target's success status. */
  async complete(output: Json = {}): Promise<void> {
    const { data, error } = await this.db
      .from('jobs')
      .update({ status: 'succeeded', progress: 100, stage: 'Done', output, error: null, finished_at: this.now().toISOString() })
      .eq('id', this.id)
      .eq('status', 'running')
      .select('id');
    if (error) throw new Error(`complete job ${this.id}: ${error.message}`);
    if (!data || data.length === 0) {
      // fail_stale_jobs (or a cancel) got there first: the row stays failed/canceled (and refunded) for auditing.
      console.warn(`complete job ${this.id}: not running any more, status left unchanged`);
    }
  }

  /** Mark the job failed (terminal) and mirror the failure onto its target row. Idempotent. */
  async fail(err: unknown): Promise<void> {
    const code = errorCodeOf(err);
    await this.db
      .from('jobs')
      .update({ status: 'failed', error: `${code}: ${errorMessageOf(err)}`, finished_at: this.now().toISOString() })
      .eq('id', this.id)
      .in('status', ['queued', 'running']);
    await this.markTargetFailed(code);
    await refundJobUsage(this.db, this.id);
  }

  /** Target row -> running state (claim time). */
  async markTargetRunning(): Promise<void> {
    const input = this.input as Record<string, unknown>;
    switch (this.kind) {
      case 'process_material':
        await this.db.from('materials').update({ status: 'processing', error: null }).eq('id', String(input.material_id)).in('status', ['uploaded', 'processing', 'failed']);
        break;
      case 'generate_study_set':
        await this.db.from('study_sets').update({ status: 'generating', error: null }).eq('id', String(input.study_set_id)).in('status', ['queued', 'generating', 'failed']);
        break;
      case 'tutor_reply':
        await this.db.from('tutor_messages').update({ status: 'streaming', error: null }).eq('id', String(input.assistant_message_id)).eq('status', 'pending');
        break;
      default:
        // grade_test_answer: test_answers stays 'submitted' until graded. generate_plan: no target status.
        break;
    }
  }

  /** Target row -> failed with the stable code (only from non-terminal states). */
  async markTargetFailed(code: JobErrorCode): Promise<void> {
    const input = this.input as Record<string, unknown>;
    switch (this.kind) {
      case 'process_material':
        if (input.material_id) {
          await this.db.from('materials').update({ status: 'failed', error: code }).eq('id', String(input.material_id)).in('status', ['uploaded', 'processing']);
        }
        break;
      case 'generate_study_set':
        if (input.study_set_id) {
          await this.db.from('study_sets').update({ status: 'failed', error: code }).eq('id', String(input.study_set_id)).in('status', ['queued', 'generating']);
        }
        break;
      case 'grade_test_answer':
        if (input.test_answer_id) {
          await this.db.from('test_answers').update({ status: 'failed', graded_at: this.now().toISOString() }).eq('id', String(input.test_answer_id)).eq('status', 'submitted');
        }
        break;
      case 'tutor_reply':
        if (input.assistant_message_id) {
          await this.db.from('tutor_messages').update({ status: 'failed', error: code }).eq('id', String(input.assistant_message_id)).in('status', ['pending', 'streaming']);
        }
        break;
      default:
        break;
    }
  }
}

/**
 * Fail a job by id from outside a JobHandle (Trigger.dev onFailure hook, crash recovery).
 * No-op when the job is gone or already terminal.
 */
export async function failJobById(db: AdminClient, jobId: string, err: unknown): Promise<void> {
  const { data: row } = await db.from('jobs').select('*').eq('id', jobId).maybeSingle();
  if (!row || row.status === 'succeeded' || row.status === 'failed' || row.status === 'canceled') return;
  const input = (row.input ?? {}) as JobInput<JobKind>;
  await new JobHandle(db, row, input).fail(err);
}

/**
 * Give back the usage charged with a permanently failed job (docs/product-logic.md section 4). The RPC is
 * idempotent and decides what is refundable (failed jobs only, never quota_exceeded / not_found). Best effort:
 * never throws, so a refund problem can never mask the job failure itself.
 */
export async function refundJobUsage(db: AdminClient, jobId: string): Promise<void> {
  try {
    const { error } = await db.rpc('refund_job_usage', { p_job_id: jobId });
    if (error) console.warn(`refund_job_usage failed for job ${jobId}: ${error.message}`);
  } catch (e) {
    console.warn(`refund_job_usage failed for job ${jobId}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
