import { describe, expect, it } from 'vitest';
import { flashcardsInstructions, GENERATOR_SYSTEM, notesInstructions, type TaskContext } from '../prompts';
import { cacheTtlForBatch, generateStudyOutput } from './generation';
import { JobError } from './errors';
import { budgetSources, loadSourceMaterials } from './sources';
import { createTestDeps, claudeJson, seedCourse } from './testing';

const ctx: TaskContext = { title: 'Cellular Respiration', difficulty: 'medium', courseName: 'Biology 101', studyLevel: 'college', existingTopics: ['Glycolysis'] };

const notes = {
  kind: 'notes',
  summary: 'Cells turn glucose into ATP.',
  key_points: ['Glycolysis makes 2 ATP.'],
  sections: [{ title: 'Glycolysis', body: 'Splits glucose.', source: { material: 'M1', page: 1, seconds: -1 }, exam_hint: '' }],
  key_terms: [{ term: 'ATP', definition: 'Energy currency.' }],
};
const flashcards = { kind: 'flashcards', cards: [{ front: 'Where does glycolysis happen?', back: 'Cytoplasm', explanation: '', memory_tip: '', topic: 'Glycolysis' }] };

async function setup() {
  const deps = createTestDeps();
  const seeded = seedCourse(deps.fakes.db);
  const sources = budgetSources(await loadSourceMaterials(deps.db, { userId: seeded.userId, materialIds: [seeded.recordingId, seeded.pdfId] }));
  return { deps, sources };
}

describe('generateStudyOutput', () => {
  it('sends a prefix (system, format, materials) that is identical across kinds, so a batch shares one cache entry', async () => {
    const { deps, sources } = await setup();
    deps.fakes.claude.reply(claudeJson({ result: notes }), claudeJson({ result: flashcards }));
    const opts = { client: deps.claude, onUsage: deps.onUsage };

    const a = await generateStudyOutput({ kind: 'notes', sources, instructions: notesInstructions(ctx, {}), batchSize: 2 }, opts);
    const b = await generateStudyOutput({ kind: 'flashcards', sources, instructions: flashcardsInstructions(ctx, { count: 20 }), batchSize: 2 }, opts);
    expect(a.output.kind).toBe('notes');
    expect(b.output.kind).toBe('flashcards');

    const [r1, r2] = deps.fakes.claude.requests;
    expect(r1!.system).toEqual(r2!.system);
    expect(JSON.stringify(r1!.output_config)).toBe(JSON.stringify(r2!.output_config));
    expect(r1!.model).toBe(r2!.model);
    expect(r1!.thinking).toEqual(r2!.thinking);

    const c1 = r1!.messages[0]!.content as { type: string; text: string; cache_control?: unknown }[];
    const c2 = r2!.messages[0]!.content as { type: string; text: string; cache_control?: unknown }[];
    // materials identical, breakpoint only on the last material block, instructions after it
    expect(c1.slice(0, -1)).toEqual(c2.slice(0, -1));
    expect(c1.filter((b) => b.cache_control)).toHaveLength(1);
    expect(c1.at(-2)?.cache_control).toEqual({ type: 'ephemeral' });
    expect(c1.at(-1)?.text).toContain('Task: notes');
    expect(c2.at(-1)?.text).toContain('exactly 20 flashcards');
    expect(r1!.max_tokens).not.toBe(undefined);
    expect((r1!.system as { text: string }[])[0]!.text).toBe(GENERATOR_SYSTEM);
  });

  it('materials are ordered by creation, not by the order of ids in the request', async () => {
    const { sources } = await setup();
    expect(sources.map((s) => s.ref)).toEqual(['M1', 'M2']);
    expect(sources[0]!.kind).toBe('pdf');
  });

  it('asks again once when the envelope holds the wrong kind', async () => {
    const { deps, sources } = await setup();
    deps.fakes.claude.reply(claudeJson({ result: flashcards }), claudeJson({ result: notes }));
    const res = await generateStudyOutput({ kind: 'notes', sources, instructions: 'x' }, { client: deps.claude, onUsage: deps.onUsage });
    expect(res.output.kind).toBe('notes');
    expect(deps.fakes.claude.requests).toHaveLength(2);
    expect(res.usage).toHaveLength(2);
  });

  it('fails permanently without material text', async () => {
    const deps = createTestDeps();
    const err = await generateStudyOutput({ kind: 'notes', sources: [], instructions: 'x' }, { client: deps.claude }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JobError);
    expect((err as JobError).code).toBe('materials_failed');
  });

  it('uses the 1-hour TTL only for batches of 3+', () => {
    expect(cacheTtlForBatch(1)).toBe('5m');
    expect(cacheTtlForBatch(2)).toBe('5m');
    expect(cacheTtlForBatch(3)).toBe('1h');
  });
});
