import { AbortTaskRunError } from '@trigger.dev/sdk';
import { describe, expect, it } from 'vitest';
import { JobError } from '../lib/errors';
import { claudeJson, claudeRefusal } from '../lib/testing';
import { PROMPT_VERSION } from '../prompts';
import {
  childRows,
  flashcardsResult,
  lessonResult,
  notesResult,
  quizResult,
  row,
  runGenerate,
  seedSet,
  setup,
  writtenTestResult,
} from './test-helpers';

describe('generate-study-set: happy paths', () => {
  it('notes: writes study_sets.content and item_count', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'notes', settings: {} });
    t.deps.fakes.claude.reply(claudeJson(notesResult(3)));

    expect(await runGenerate(t.deps, jobId)).toEqual({ jobId, skipped: null });

    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'ready', error: null, item_count: 3 });
    const content = row(t.deps, 'study_sets', setId)!.content as { summary: string; key_points: string[]; sections: Record<string, unknown>[]; key_terms: unknown[] };
    expect(content.summary).toBe('Cells turn glucose into ATP in three stages.');
    expect(content.sections).toEqual([
      { title: 'Section 1', body: '- point 1', page: 1 },
      { title: 'Section 2', body: '- point 2', page: 2, exam_hint: 'On the exam' },
      { title: 'Section 3', body: '- point 3', page: 3 },
    ]);
    expect(content.key_terms).toEqual([{ term: 'ATP', definition: 'The energy currency of the cell.' }]);
    const job = row(t.deps, 'jobs', jobId)!;
    expect(job).toMatchObject({ status: 'succeeded', progress: 100 });
    expect(job.output).toMatchObject({ item_count: 3, cache_ttl: '5m', prompt_version: PROMPT_VERSION });
    expect((job.output as { usage: { inputTokens: number } }).usage.inputTokens).toBe(1200);
  });

  it('flashcards: exact rows, explicit user_id/study_set_id, topic reuse and creation', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'flashcards', settings: { count: 5 } });
    t.deps.fakes.claude.reply(claudeJson(flashcardsResult(5, 'glycolysis')));

    await runGenerate(t.deps, jobId);

    const cards = childRows(t.deps, 'flashcards', setId);
    expect(cards).toHaveLength(5);
    const newTopic = t.deps.fakes.db.rows('topics').find((r) => r.name === 'ATP yield');
    expect(newTopic).toMatchObject({ course_id: t.s.courseId, user_id: t.s.userId });
    expect(t.deps.fakes.db.rows('topics')).toHaveLength(3); // Glycolysis + Krebs cycle (existing) + ATP yield (new)
    expect(cards[0]).toMatchObject({
      user_id: t.s.userId,
      study_set_id: setId,
      position: 0,
      front: 'Front 1',
      back: 'Back 1',
      explanation: 'Because.',
      memory_tip: 'Spend 2, earn 4.',
      topic_id: t.s.topicIds['Glycolysis'], // case-insensitive reuse, no duplicate topic
    });
    expect(cards[1]).toMatchObject({ position: 1, explanation: null, memory_tip: null, topic_id: newTopic!.id });
    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'ready', error: null, item_count: 5 });
  });

  it('quiz: choices stay a JSON array, source label is "Title, p. N"', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'quiz', settings: { question_count: 10, timed: false } });
    t.deps.fakes.claude.reply(claudeJson(quizResult(10)));

    await runGenerate(t.deps, jobId);

    const qs = childRows(t.deps, 'quiz_questions', setId);
    expect(qs).toHaveLength(10);
    expect(Array.isArray(qs[0]!.choices)).toBe(true);
    expect(qs[0]).toMatchObject({
      user_id: t.s.userId,
      study_set_id: setId,
      position: 0,
      prompt: 'Question 1?',
      choices: ['A1-0', 'B1-0', 'C1-0', 'D1-0'],
      correct_index: 0,
      explanation: 'Because.',
      source_material_id: t.s.pdfId,
      source_page: 2,
      source_label: 'Lecture 12 – Cellular Respiration, p. 2',
      topic_id: t.deps.fakes.db.rows('topics').find((r) => r.name === 'Krebs cycle')!.id,
    });
    expect(qs[5]!.correct_index).toBe(1);
    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'ready', item_count: 10 });
  });

  it('written_test: points, hint, model answer, rubric key_points', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'written_test', settings: { question_count: 3 } });
    t.deps.fakes.claude.reply(claudeJson(writtenTestResult(3)));

    await runGenerate(t.deps, jobId);

    const qs = childRows(t.deps, 'test_questions', setId);
    expect(qs).toHaveLength(3);
    expect(qs[0]).toMatchObject({
      user_id: t.s.userId,
      study_set_id: setId,
      position: 0,
      prompt: 'Explain step 1.',
      points: 10,
      hint: 'Think about oxygen.',
      model_answer: 'Oxygen accepts electrons at the end of the chain.',
      rubric: { key_points: [{ point: 'Names oxygen', points: 5 }, { point: 'Final electron acceptor', points: 5 }] },
      topic_id: t.s.topicIds['Glycolysis'],
    });
    expect(qs[1]!.hint).toBeNull();
    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'ready', item_count: 3 });
  });

  it('lesson: parts with content blocks, exam tip and quick check', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'lesson', settings: {} });
    t.deps.fakes.claude.reply(claudeJson(lessonResult(3)));

    await runGenerate(t.deps, jobId);

    const parts = childRows(t.deps, 'lesson_parts', setId);
    expect(parts).toHaveLength(3);
    expect(parts[0]).toMatchObject({
      user_id: t.s.userId,
      study_set_id: setId,
      position: 0,
      title: 'Part 1',
      subtitle: 'Intro',
      est_minutes: 8,
      content: {
        blocks: [
          { type: 'paragraph', text: 'Cells **burn** glucose.' },
          { type: 'bullets', items: ['one', 'two'] },
        ],
        exam_tip: 'Know the ATP yield.',
        quick_check: { question: 'Where does glycolysis happen?', options: ['Cytoplasm', 'Nucleus'], answer_index: 0 },
      },
    });
    expect(parts[1]!.subtitle).toBeNull();
    expect((parts[1]!.content as Record<string, unknown>).exam_tip).toBeUndefined();
    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'ready', item_count: 3 });
  });

  it('reads settings, difficulty and materials from the DB, and sends the task context', async () => {
    const t = setup();
    const { jobId } = seedSet(t, { kind: 'flashcards', settings: { count: 5, focus_topics: ['Krebs'] }, difficulty: 'hard', materialIds: [t.s.pdfId, t.s.recordingId] });
    t.deps.fakes.claude.reply(claudeJson(flashcardsResult(5)));

    await runGenerate(t.deps, jobId);

    const content = t.deps.fakes.claude.requests[0]!.messages[0]!.content as { type: string; text: string }[];
    const material = content.slice(0, -1).map((b) => b.text).join('\n');
    expect(material).toContain('Lecture 12 – Cellular Respiration');
    expect(material).toContain('Lecture recording · Nov 30');
    const instructions = content.at(-1)!.text;
    expect(instructions).toContain('Biology 101');
    expect(instructions).toContain('Krebs');
    expect(instructions).toContain('hard');
    expect(instructions).toContain('a college student');
    expect(instructions).toContain('Glycolysis; Krebs cycle');
  });
});

describe('generate-study-set: re-runs and failures', () => {
  it('is idempotent: a re-run replaces the rows instead of duplicating them', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'flashcards', settings: { count: 5 } });
    t.deps.fakes.claude.reply(claudeJson(flashcardsResult(5)), claudeJson(flashcardsResult(6)));
    await runGenerate(t.deps, jobId);

    // A second job for the same set (e.g. a retry after a crash that left the set in 'generating').
    const second = seedSet(t, { kind: 'flashcards', settings: { count: 6 } });
    t.deps.fakes.db.table('study_sets').splice(t.deps.fakes.db.table('study_sets').indexOf(row(t.deps, 'study_sets', second.setId)!), 1);
    const job2 = t.deps.fakes.db.rows('jobs').find((r) => r.id === second.jobId)!;
    job2.input = { ...(job2.input as object), study_set_id: setId };
    row(t.deps, 'study_sets', setId)!.settings = { count: 6 };

    await runGenerate(t.deps, second.jobId);

    const cards = childRows(t.deps, 'flashcards', setId);
    expect(cards.map((c) => c.position)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ item_count: 6, status: 'ready' });
    expect(t.deps.fakes.db.rows('topics')).toHaveLength(3);
  });

  it('invalid settings fail the set permanently with invalid_settings', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'flashcards', settings: { count: 2 } });

    await expect(runGenerate(t.deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);

    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'failed', error: 'invalid_settings' });
    expect(row(t.deps, 'jobs', jobId)).toMatchObject({ status: 'failed' });
    expect(String(row(t.deps, 'jobs', jobId)!.error)).toMatch(/^invalid_settings:/);
    expect(t.deps.fakes.claude.requests).toHaveLength(0);
  });

  it('no ready materials: materials_failed', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'notes', settings: {} });
    row(t.deps, 'materials', t.s.pdfId)!.status = 'failed';

    await expect(runGenerate(t.deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);

    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'failed', error: 'materials_failed' });
    expect(t.deps.fakes.claude.requests).toHaveLength(0);
  });

  it('some materials failed: proceeds with the ready ones', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'notes', settings: {}, materialIds: [t.s.pdfId, t.s.recordingId] });
    row(t.deps, 'materials', t.s.recordingId)!.status = 'failed';
    t.deps.fakes.claude.reply(claudeJson(notesResult(3)));

    await runGenerate(t.deps, jobId);

    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'ready', item_count: 3 });
    const blocks = t.deps.fakes.claude.requests[0]!.messages[0]!.content as { text: string }[];
    const all = blocks.map((b) => b.text).join('\n');
    expect(all).toContain('Lecture 12 – Cellular Respiration');
    expect(all).not.toContain('Lecture recording');
  });

  it('too few usable items (< 60%) is a transient generation_failed and writes nothing', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'flashcards', settings: { count: 10 } });
    t.deps.fakes.claude.reply(claudeJson(flashcardsResult(5)));

    const err = await runGenerate(t.deps, jobId).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(JobError);
    expect(err).toMatchObject({ code: 'generation_failed', retryable: true });
    expect(childRows(t.deps, 'flashcards', setId)).toHaveLength(0);
    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'generating' });
    expect(row(t.deps, 'jobs', jobId)).toMatchObject({ status: 'running' });
  });

  it('accepts >= 60% and stores the real count', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'flashcards', settings: { count: 10 } });
    t.deps.fakes.claude.reply(claudeJson(flashcardsResult(6)));

    await runGenerate(t.deps, jobId);

    expect(childRows(t.deps, 'flashcards', setId)).toHaveLength(6);
    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'ready', item_count: 6 });
  });

  it('the last attempt of a transient failure fails the set with generation_failed', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'lesson', settings: {} });
    t.deps.fakes.claude.reply(claudeJson(lessonResult(1)));

    await expect(runGenerate(t.deps, jobId, 3)).rejects.toBeInstanceOf(JobError);

    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'failed', error: 'generation_failed' });
    expect(childRows(t.deps, 'lesson_parts', setId)).toHaveLength(0);
  });

  it('a notes result without sections is rejected', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'notes', settings: {} });
    t.deps.fakes.claude.reply(claudeJson(notesResult(0)));

    await expect(runGenerate(t.deps, jobId)).rejects.toMatchObject({ code: 'generation_failed', retryable: true });
    expect(row(t.deps, 'study_sets', setId)!.content).toBeNull();
  });

  it('a refusal fails the set with content_refused through runJob', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'quiz', settings: { question_count: 10, timed: false } });
    t.deps.fakes.claude.reply(claudeRefusal('cyber'));

    await expect(runGenerate(t.deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);

    expect(row(t.deps, 'study_sets', setId)).toMatchObject({ status: 'failed', error: 'content_refused' });
    expect(String(row(t.deps, 'jobs', jobId)!.error)).toMatch(/^content_refused:/);
    expect(childRows(t.deps, 'quiz_questions', setId)).toHaveLength(0);
  });

  it('the study set deleted mid-run: not_found, permanent', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'flashcards', settings: { count: 5 } });
    t.deps.fakes.claude.reply(() => {
      const sets = t.deps.fakes.db.table('study_sets');
      sets.splice(sets.indexOf(row(t.deps, 'study_sets', setId)!), 1);
      return claudeJson(flashcardsResult(5));
    });

    await expect(runGenerate(t.deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);
    expect(String(row(t.deps, 'jobs', jobId)!.error)).toMatch(/^not_found:/);
  });

  it('a study set that is gone before the run starts fails with not_found', async () => {
    const t = setup();
    const { setId, jobId } = seedSet(t, { kind: 'notes', settings: {} });
    const sets = t.deps.fakes.db.table('study_sets');
    sets.splice(sets.indexOf(row(t.deps, 'study_sets', setId)!), 1);

    await expect(runGenerate(t.deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);
    expect(String(row(t.deps, 'jobs', jobId)!.error)).toMatch(/^not_found:/);
  });

  it('a podcast job is rejected: the dispatcher routes it to generate-podcast', async () => {
    const t = setup();
    const { jobId } = seedSet(t, { kind: 'notes', settings: {} });
    const job = t.deps.fakes.db.rows('jobs').find((r) => r.id === jobId)!;
    job.input = { ...(job.input as object), kind: 'podcast' };

    await expect(runGenerate(t.deps, jobId)).rejects.toBeInstanceOf(AbortTaskRunError);
    expect(String(job.error)).toMatch(/^internal_error:/);
    expect(t.deps.fakes.claude.requests).toHaveLength(0);
  });
});

describe('generate-study-set: batch cache contract', () => {
  it('the 2nd generation in a batch sends the same system, output_config and material blocks as the 1st', async () => {
    const t = setup();
    const batchId = crypto.randomUUID();
    const first = seedSet(t, { kind: 'flashcards', settings: { count: 5 }, batchId, materialIds: [t.s.pdfId, t.s.recordingId] });
    const second = seedSet(t, { kind: 'quiz', settings: { question_count: 10, timed: true, seconds_per_question: 45, topics: ['Krebs'] }, batchId, materialIds: [t.s.pdfId, t.s.recordingId] });
    t.deps.fakes.claude.reply(claudeJson(flashcardsResult(5)), claudeJson(quizResult(10)));

    await runGenerate(t.deps, first.jobId);
    await runGenerate(t.deps, second.jobId);

    const [a, b] = t.deps.fakes.claude.requests;
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    expect(b!.system).toEqual(a!.system);
    expect(b!.output_config).toEqual(a!.output_config);
    expect(b!.model).toBe(a!.model);
    expect(b!.thinking).toEqual(a!.thinking);

    const blocksA = a!.messages[0]!.content as { type: string; text: string; cache_control?: unknown }[];
    const blocksB = b!.messages[0]!.content as { type: string; text: string; cache_control?: unknown }[];
    const materialA = blocksA.slice(0, -1);
    const materialB = blocksB.slice(0, -1);
    expect(materialA).toHaveLength(2);
    expect(materialB).toEqual(materialA); // text and cache_control (incl. ttl) byte-identical
    expect(materialA.at(-1)!.cache_control).toEqual({ type: 'ephemeral' }); // batch of 2 -> 5m TTL
    expect(blocksB.at(-1)!.text).not.toBe(blocksA.at(-1)!.text); // only the kind instructions differ
    expect(blocksA.at(-1)!.cache_control).toBeUndefined();
    expect(blocksB.at(-1)!.cache_control).toBeUndefined();
  });

  it('a batch of 3+ uses the 1-hour TTL', async () => {
    const t = setup();
    const batchId = crypto.randomUUID();
    const a = seedSet(t, { kind: 'notes', settings: {}, batchId });
    seedSet(t, { kind: 'lesson', settings: {}, batchId });
    seedSet(t, { kind: 'flashcards', settings: { count: 5 }, batchId });
    t.deps.fakes.claude.reply(claudeJson(notesResult(3)));

    await runGenerate(t.deps, a.jobId);

    const blocks = t.deps.fakes.claude.requests[0]!.messages[0]!.content as { cache_control?: unknown }[];
    expect(blocks.at(-2)!.cache_control).toEqual({ type: 'ephemeral', ttl: '1h' });
    expect(row(t.deps, 'jobs', a.jobId)!.output).toMatchObject({ cache_ttl: '1h' });
  });
});
