import { AbortTaskRunError } from '@trigger.dev/sdk';
import { describe, expect, it } from 'vitest';
import { claudeJson, claudeRefusal, createTestDeps, fakeRunContext, seedCourse, seedJob, type TestDeps } from '../lib/testing';
import { runJob } from '../lib/trigger/run-job';
import { gradeAnswerJob } from './grade-answer';

function setup(opts: { rubric?: unknown; status?: string } = {}) {
  const deps = createTestDeps();
  const db = deps.fakes.db;
  const s = seedCourse(db);
  const [set] = db.seed('study_sets', { user_id: s.userId, course_id: s.courseId, kind: 'written_test', status: 'ready', title: 'Respiration test', settings: {}, item_count: 1 });
  const setId = String(set!.id);
  const [q] = db.seed('test_questions', {
    user_id: s.userId,
    study_set_id: setId,
    position: 0,
    prompt: 'Why does the electron transport chain need oxygen?',
    points: 10,
    hint: null,
    model_answer: 'Oxygen is the final electron acceptor.',
    rubric: opts.rubric === undefined ? { key_points: [{ point: 'Names oxygen', points: 5 }, { point: 'Final acceptor', points: 5 }] } : opts.rubric,
  });
  const [attempt] = db.seed('test_attempts', { user_id: s.userId, study_set_id: setId });
  const [answer] = db.seed('test_answers', {
    user_id: s.userId,
    attempt_id: attempt!.id,
    question_id: q!.id,
    answer_text: 'Oxygen takes the electrons at the end.',
    status: opts.status ?? 'submitted',
    submitted_at: new Date().toISOString(),
    score: null,
    feedback: null,
    graded_at: null,
  });
  const answerId = String(answer!.id);
  const jobId = seedJob(db, { userId: s.userId, kind: 'grade_test_answer', input: { test_answer_id: answerId } });
  return { deps, db, s, answerId, jobId };
}

/** match_chunks like the SQL function: returns the course's chunks with material titles. */
function registerMatchChunks(deps: TestDeps, courseId: string) {
  deps.fakes.db.onRpc('match_chunks', (args) => {
    expect(args.p_course_id).toBe(courseId);
    expect(args.match_count).toBe(4);
    expect(String(args.query_embedding)).toMatch(/^\[.*\]$/);
    return deps.fakes.db
      .rows('material_chunks')
      .filter((c) => c.course_id === courseId && c.page !== null)
      .slice(0, 4)
      .map((c) => ({
        chunk_id: c.id,
        material_id: c.material_id,
        material_title: deps.fakes.db.rows('materials').find((m) => m.id === c.material_id)!.title,
        content: c.content,
        page: c.page,
        start_seconds: c.start_seconds,
        similarity: 0.9,
      }));
  });
}

const grading = (over: Record<string, unknown> = {}) => ({
  score: 7.3,
  summary: 'Good start!',
  detail: 'Say that oxygen is the final acceptor.',
  got_right: ['Oxygen is involved'],
  missed: ['Final electron acceptor'],
  model_answer: 'Oxygen is the final electron acceptor.',
  ...over,
});

const run = (deps: TestDeps, jobId: string, attempt = 1) =>
  runJob({ kind: 'grade_test_answer', jobId, ctx: fakeRunContext(attempt), db: deps.db }, (job) => gradeAnswerJob(deps, job));

const answerRow = (deps: TestDeps, id: string) => deps.fakes.db.rows('test_answers').find((r) => r.id === id)!;

describe('grade-test-answer', () => {
  it('grades a submitted answer: rounds the score, stores feedback, grounds on course excerpts', async () => {
    const { deps, s, answerId, jobId } = setup();
    registerMatchChunks(deps, s.courseId);
    deps.fakes.claude.reply(claudeJson(grading()));

    await run(deps, jobId);

    const a = answerRow(deps, answerId);
    expect(a).toMatchObject({
      status: 'graded',
      score: 7.5,
      feedback: {
        summary: 'Good start!',
        detail: 'Say that oxygen is the final acceptor.',
        got_right: ['Oxygen is involved'],
        missed: ['Final electron acceptor'],
        model_answer: 'Oxygen is the final electron acceptor.',
      },
    });
    expect(a.graded_at).toBeTruthy();
    const job = deps.fakes.db.rows('jobs')[0]!;
    expect(job).toMatchObject({ status: 'succeeded' });
    expect(job.output).toMatchObject({ score: 7.5 });

    // Request: grade route, frozen grader system prompt, rubric + labelled excerpts in the user prompt.
    const req = deps.fakes.claude.requests[0]!;
    expect(req.output_config?.effort).toBe('medium');
    expect(req.output_config?.format).toBeDefined();
    const prompt = req.messages[0]!.content as string;
    expect(prompt).toContain('Why does the electron transport chain need oxygen?');
    expect(prompt).toContain('(5 pts) Names oxygen');
    expect(prompt).toContain('Oxygen takes the electrons at the end.');
    expect(prompt).toContain('source="Lecture 12 – Cellular Respiration, p. 1"');
    expect(prompt).toContain('Glycolysis splits one glucose');
    expect(deps.fakes.voyage.calls[0]).toMatchObject({ inputType: 'query', input: ['Why does the electron transport chain need oxygen?'] });
  });

  it('clamps the score to the question points and drops an empty detail', async () => {
    const { deps, s, answerId, jobId } = setup();
    registerMatchChunks(deps, s.courseId);
    deps.fakes.claude.reply(claudeJson(grading({ score: 14, detail: '', missed: [] })));

    await run(deps, jobId);

    const a = answerRow(deps, answerId);
    expect(a.score).toBe(10);
    expect(a.feedback).toEqual({
      summary: 'Good start!',
      got_right: ['Oxygen is involved'],
      missed: [],
      model_answer: 'Oxygen is the final electron acceptor.',
    });
  });

  it('clamps a negative score to 0', async () => {
    const { deps, s, answerId, jobId } = setup();
    registerMatchChunks(deps, s.courseId);
    deps.fakes.claude.reply(claudeJson(grading({ score: -3 })));
    await run(deps, jobId);
    expect(answerRow(deps, answerId).score).toBe(0);
  });

  it('skips an already graded answer without calling Claude', async () => {
    const { deps, answerId, jobId } = setup({ status: 'graded' });
    await run(deps, jobId);

    expect(deps.fakes.claude.requests).toHaveLength(0);
    expect(answerRow(deps, answerId)).toMatchObject({ status: 'graded', score: null });
    expect(deps.fakes.db.rows('jobs')[0]).toMatchObject({ status: 'succeeded', output: { skipped: 'already_graded' } });
  });

  it('rejects an answer that is not submitted (invalid_settings, permanent)', async () => {
    const { deps, jobId } = setup({ status: 'draft' });
    await expect(run(deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);
    expect(String(deps.fakes.db.rows('jobs')[0]!.error)).toMatch(/^invalid_settings:/);
    expect(deps.fakes.claude.requests).toHaveLength(0);
  });

  it('tolerates a match_chunks failure: grades with no excerpts', async () => {
    const { deps, answerId, jobId } = setup();
    deps.fakes.db.onRpc('match_chunks', () => {
      throw { message: 'statement timeout', code: '57014' };
    });
    deps.fakes.claude.reply(claudeJson(grading({ score: 9 })));

    await run(deps, jobId);

    expect(answerRow(deps, answerId)).toMatchObject({ status: 'graded', score: 9 });
    const prompt = deps.fakes.claude.requests[0]!.messages[0]!.content as string;
    expect(prompt).toContain('<course_excerpts>\n(none)\n</course_excerpts>');
  });

  it('tolerates a Voyage failure the same way', async () => {
    const { deps, answerId, jobId } = setup();
    deps.fakes.voyage.failNext = new Error('voyage down');
    deps.fakes.claude.reply(claudeJson(grading()));
    await run(deps, jobId);
    expect(answerRow(deps, answerId).status).toBe('graded');
  });

  it('a null rubric becomes an empty list (judged against the model answer)', async () => {
    const { deps, s, jobId } = setup({ rubric: null });
    registerMatchChunks(deps, s.courseId);
    deps.fakes.claude.reply(claudeJson(grading()));
    await run(deps, jobId);
    expect(deps.fakes.claude.requests[0]!.messages[0]!.content as string).toContain('(no rubric: judge against the model answer)');
  });

  it('a refusal fails the job (content_refused) and marks the answer failed', async () => {
    const { deps, s, answerId, jobId } = setup();
    registerMatchChunks(deps, s.courseId);
    deps.fakes.claude.reply(claudeRefusal('general_harms'));

    await expect(run(deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);

    expect(answerRow(deps, answerId).status).toBe('failed');
    expect(String(deps.fakes.db.rows('jobs')[0]!.error)).toMatch(/^content_refused:/);
  });

  it('an answer deleted mid-run: not_found, permanent', async () => {
    const { deps, s, answerId, jobId } = setup();
    registerMatchChunks(deps, s.courseId);
    deps.fakes.claude.reply(() => {
      const rows = deps.fakes.db.table('test_answers');
      rows.splice(rows.indexOf(answerRow(deps, answerId)), 1);
      return claudeJson(grading());
    });

    await expect(run(deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);
    expect(String(deps.fakes.db.rows('jobs')[0]!.error)).toMatch(/^not_found:/);
  });

  it('an answer that is gone before the run: not_found', async () => {
    const { deps, answerId, jobId } = setup();
    const rows = deps.fakes.db.table('test_answers');
    rows.splice(rows.indexOf(answerRow(deps, answerId)), 1);
    await expect(run(deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);
    expect(String(deps.fakes.db.rows('jobs')[0]!.error)).toMatch(/^not_found:/);
  });

  it('does not overwrite a grade written by another run', async () => {
    const { deps, s, answerId, jobId } = setup();
    registerMatchChunks(deps, s.courseId);
    deps.fakes.claude.reply(() => {
      Object.assign(answerRow(deps, answerId), { status: 'graded', score: 3 });
      return claudeJson(grading({ score: 9 }));
    });

    await run(deps, jobId);

    expect(answerRow(deps, answerId)).toMatchObject({ status: 'graded', score: 3 });
    expect(deps.fakes.db.rows('jobs')[0]).toMatchObject({ status: 'succeeded', output: { skipped: 'already_graded' } });
  });
});
