import { AbortTaskRunError } from '@trigger.dev/sdk';
import { describe, expect, it, vi } from 'vitest';
import { claimJob, failJobById, refundJobUsage } from './jobs';
import { permanent, transient } from './errors';
import { runJob } from './trigger/run-job';
import { createTestDeps, fakeRunContext, seedCourse, seedJob } from './testing';

function setup() {
  const deps = createTestDeps();
  const db = deps.fakes.db;
  const s = seedCourse(db);
  const [m] = db.seed('materials', { user_id: s.userId, course_id: s.courseId, kind: 'pdf', status: 'uploaded', title: 'New PDF', progress: 0 });
  const materialId = String(m!.id);
  const jobId = seedJob(db, { userId: s.userId, kind: 'process_material', input: { material_id: materialId }, materialId, courseId: s.courseId });
  const job = () => db.rows('jobs').find((r) => r.id === jobId)!;
  const material = () => db.rows('materials').find((r) => r.id === materialId)!;
  return { deps, db, s, jobId, materialId, job, material };
}

describe('claimJob', () => {
  it('marks the job running (attempts + 1, run id) and the material processing', async () => {
    const { deps, jobId, job, material } = setup();
    const claim = await claimJob(deps.db, jobId, 'process_material', { runId: 'run_1' });
    expect(claim.status).toBe('claimed');
    expect(job()).toMatchObject({ status: 'running', attempts: 1, trigger_run_id: 'run_1' });
    expect(job().started_at).toBeTruthy();
    expect(material().status).toBe('processing');
  });

  it('skips finished, missing, and actively-running-elsewhere jobs', async () => {
    const { deps, db, jobId, job } = setup();
    expect((await claimJob(deps.db, '00000000-0000-4000-8000-000000000000', 'process_material')).status).toBe('skip');
    await claimJob(deps.db, jobId, 'process_material', { runId: 'run_1' });
    const other = await claimJob(deps.db, jobId, 'process_material', { runId: 'run_2' });
    expect(other).toEqual({ status: 'skip', reason: 'running_elsewhere' });
    // the same run (Trigger.dev retry attempt) may re-claim
    expect((await claimJob(deps.db, jobId, 'process_material', { runId: 'run_1' })).status).toBe('claimed');
    expect(job().attempts).toBe(2);
    job().status = 'succeeded';
    expect(await claimJob(deps.db, jobId, 'process_material', { runId: 'run_1' })).toEqual({ status: 'skip', reason: 'finished' });
    expect(db.rows('jobs')).toHaveLength(1);
  });

  it('fails a job whose input does not match the contract', async () => {
    const { deps, db, s } = setup();
    const bad = seedJob(db, { userId: s.userId, kind: 'grade_test_answer', input: { nope: true } });
    expect((await claimJob(deps.db, bad, 'grade_test_answer')).status).toBe('skip');
    expect(db.rows('jobs').find((r) => r.id === bad)).toMatchObject({ status: 'failed' });
  });
});

describe('JobHandle', () => {
  it('throttles progress, keeps it monotonic, and mirrors it to the material', async () => {
    const { deps, jobId, job, material } = setup();
    const claim = await claimJob(deps.db, jobId, 'process_material');
    if (claim.status !== 'claimed') throw new Error('not claimed');
    await claim.job.progress(20, 'Extracting text', { force: true });
    await claim.job.progress(10, 'backwards', { force: true });
    expect(job()).toMatchObject({ progress: 20, stage: 'backwards' });
    expect(material().progress).toBe(20);
    await claim.job.progress(150, 'Done?', { force: true });
    expect(job().progress).toBe(99);
  });

  it('fail() writes the code to the job and the target row', async () => {
    const { deps, jobId, job, material } = setup();
    const claim = await claimJob(deps.db, jobId, 'process_material');
    if (claim.status !== 'claimed') throw new Error('not claimed');
    await claim.job.fail(permanent('unsupported_file', 'encrypted PDF'));
    expect(job()).toMatchObject({ status: 'failed', error: 'unsupported_file: encrypted PDF' });
    expect(material()).toMatchObject({ status: 'failed', error: 'unsupported_file' });
    await failJobById(deps.db, jobId, new Error('again')); // terminal: no-op
    expect(job().error).toBe('unsupported_file: encrypted PDF');
  });
});

describe('refund on fail', () => {
  async function claimed() {
    const ctx = setup();
    const claim = await claimJob(ctx.deps.db, ctx.jobId, 'process_material');
    if (claim.status !== 'claimed') throw new Error('not claimed');
    return { ...ctx, handle: claim.job };
  }

  it('fail() calls refund_job_usage once with the job id, after the job is marked failed', async () => {
    const { db, jobId, handle, job } = await claimed();
    const calls: Record<string, unknown>[] = [];
    db.onRpc('refund_job_usage', (args) => {
      calls.push(args);
      expect(job().status).toBe('failed');
      return { refunded: true };
    });
    await handle.fail(permanent('empty_material'));
    expect(calls).toEqual([{ p_job_id: jobId }]);
  });

  it('failJobById inherits the refund', async () => {
    const { db, deps, jobId } = await claimed();
    const calls: Record<string, unknown>[] = [];
    db.onRpc('refund_job_usage', (args) => (calls.push(args), { refunded: true }));
    await failJobById(deps.db, jobId, new Error('boom'));
    expect(calls).toEqual([{ p_job_id: jobId }]);
  });

  it('is not called when the job completes', async () => {
    const { db, handle } = await claimed();
    const calls: unknown[] = [];
    db.onRpc('refund_job_usage', (args) => calls.push(args));
    await handle.complete({ ok: true });
    expect(calls).toHaveLength(0);
  });

  it('fail() still succeeds when the rpc errors or throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { jobId, handle, job } = await claimed(); // unregistered rpc -> error result
      await expect(handle.fail(permanent('empty_material'))).resolves.toBeUndefined();
      expect(job().status).toBe('failed');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(jobId));
      const throwing = { rpc: () => { throw new Error('network down'); } } as never;
      await expect(refundJobUsage(throwing, jobId)).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('runJob', () => {
  it('completes with the handler output', async () => {
    const { deps, jobId, job } = setup();
    const res = await runJob({ kind: 'process_material', jobId, ctx: fakeRunContext(), db: deps.db }, async (j) => {
      expect(j.input.material_id).toBeTruthy();
      return { chunk_count: 3 };
    });
    expect(res.skipped).toBeNull();
    expect(job()).toMatchObject({ status: 'succeeded', progress: 100, output: { chunk_count: 3 } });
    expect(job().finished_at).toBeTruthy();
  });

  it('permanent errors fail the job and abort retries', async () => {
    const { deps, jobId, job, material } = setup();
    const err = await runJob({ kind: 'process_material', jobId, ctx: fakeRunContext(1), db: deps.db }, async () => {
      throw permanent('empty_material');
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AbortTaskRunError);
    expect(job().status).toBe('failed');
    expect(material().status).toBe('failed');
  });

  it('transient errors are rethrown for retry; only the last attempt fails the job', async () => {
    const { deps, jobId, job } = setup();
    const ctx = fakeRunContext(1, 3, 'run_x');
    await expect(runJob({ kind: 'process_material', jobId, ctx, db: deps.db }, async () => { throw transient('internal_error', 'blip'); })).rejects.toThrow('blip');
    expect(job().status).toBe('running');
    const last = { ...ctx, attempt: { number: 3 } };
    await expect(runJob({ kind: 'process_material', jobId, ctx: last, db: deps.db }, async () => { throw transient('internal_error', 'blip'); })).rejects.toThrow('blip');
    expect(job()).toMatchObject({ status: 'failed', attempts: 2 });
  });
});
