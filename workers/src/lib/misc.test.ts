import { describe, expect, it } from 'vitest';
import { batchTexts, embedDocuments, embedQuery, toPgVector } from './embeddings';
import { EnvError, readEnv } from './env';
import { JobError } from './errors';
import { taskIdForJob, TASK_IDS } from './contracts';
import { ensureTopics, topicIdFor } from './topics';
import { createSignedUrl, downloadObject, listMaterialPages } from './storage';
import { createTestDeps, FakeVoyage, seedCourse } from './testing';
import { elevenLabsVoiceId, voiceInfo } from './voices';

describe('readEnv', () => {
  it('validates only the requested keys and never echoes values', () => {
    expect(readEnv(['ANTHROPIC_API_KEY'], { ANTHROPIC_API_KEY: 'sk-ant-test-123456' })).toEqual({ ANTHROPIC_API_KEY: 'sk-ant-test-123456' });
    const err = (() => {
      try {
        readEnv(['VOYAGE_API_KEY', 'SUPABASE_URL'], { VOYAGE_API_KEY: '', SUPABASE_URL: 'nope' });
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(EnvError);
    expect((err as EnvError).missing).toEqual(['VOYAGE_API_KEY', 'SUPABASE_URL']);
  });

  it('falls back to the public Next.js names and parses the voice map', () => {
    const env = readEnv(['SUPABASE_URL', 'ELEVENLABS_VOICE_IDS'], {
      NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
      ELEVENLABS_VOICE_IDS: '{"sam":"v1","jo":"v2"}',
    });
    expect(env.SUPABASE_URL).toBe('https://abc.supabase.co');
    expect(env.ELEVENLABS_VOICE_IDS).toEqual({ sam: 'v1', jo: 'v2' });
    expect(() => readEnv(['ELEVENLABS_VOICE_IDS'], { ELEVENLABS_VOICE_IDS: 'not json' })).toThrow(EnvError);
  });
});

describe('embeddings', () => {
  it('batches by count and size, keeps order, uses document/query input types and 1024 dims', async () => {
    expect(batchTexts(['a', 'b', 'c'], 2, 100).map((b) => b.length)).toEqual([2, 1]);
    expect(batchTexts(['aaaa', 'bbbb'], 10, 5).map((b) => b.length)).toEqual([1, 1]);
    const voyage = new FakeVoyage();
    const texts = Array.from({ length: 300 }, (_, i) => `chunk ${i}`);
    const vectors = await embedDocuments(voyage.asClient(), texts);
    expect(vectors).toHaveLength(300);
    expect(voyage.calls).toHaveLength(3);
    expect(voyage.calls[0]).toMatchObject({ inputType: 'document', model: 'voyage-4', outputDimension: 1024 });
    const q = await embedQuery(voyage.asClient(), 'chunk 7');
    expect(q).toEqual(vectors[7]);
    expect(voyage.calls.at(-1)?.inputType).toBe('query');
    expect(toPgVector(q).startsWith('[')).toBe(true);
    expect(() => toPgVector([1, 2])).toThrow();
  });
});

describe('contracts', () => {
  it('maps job kinds to Trigger.dev task ids (mirror of the SQL dispatcher)', () => {
    expect(taskIdForJob('process_material', {})).toBe(TASK_IDS.processMaterial);
    expect(taskIdForJob('generate_study_set', { kind: 'quiz' })).toBe('generate-study-set');
    expect(taskIdForJob('generate_study_set', { kind: 'podcast' })).toBe('generate-podcast');
    expect(taskIdForJob('grade_test_answer', {})).toBe('grade-test-answer');
    expect(taskIdForJob('generate_plan', {})).toBe('generate-plan');
    expect(taskIdForJob('tutor_reply', {})).toBeNull();
  });
});

describe('topics', () => {
  it('reuses existing names case-insensitively and creates new ones', async () => {
    const deps = createTestDeps();
    const s = seedCourse(deps.fakes.db);
    const map = await ensureTopics(deps.db, { userId: s.userId, courseId: s.courseId, names: ['glycolysis', 'Electron Transport Chain', '', null] });
    expect(topicIdFor(map, 'GLYCOLYSIS')).toBe(s.topicIds.Glycolysis);
    expect(topicIdFor(map, 'electron transport chain')).toBeTruthy();
    expect(deps.fakes.db.rows('topics')).toHaveLength(3);
    expect(topicIdFor(map, 'unknown')).toBeNull();
  });
});

describe('storage', () => {
  it('lists photo pages in page order and signs/downloads objects', async () => {
    const deps = createTestDeps();
    const st = deps.fakes.db.storage;
    st.put('materials', 'u/m/page-10', 'p10');
    st.put('materials', 'u/m/original', 'p1');
    st.put('materials', 'u/m/page-2', 'p2');
    st.put('materials', 'u/m/other.txt', 'x');
    expect(await listMaterialPages(deps.db, 'u', 'm')).toEqual([
      { page: 1, path: 'u/m/original' },
      { page: 2, path: 'u/m/page-2' },
      { page: 10, path: 'u/m/page-10' },
    ]);
    expect(await createSignedUrl(deps.db, 'materials', 'u/m/original')).toContain('/sign/materials/u/m/original');
    expect((await downloadObject(deps.db, 'materials', 'u/m/page-2')).toString()).toBe('p2');
    const err = await downloadObject(deps.db, 'materials', 'u/m/missing').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JobError);
    expect((err as JobError).code).toBe('not_found');
  });
});

describe('voices', () => {
  it('falls back to the slot default for unknown keys', () => {
    expect(voiceInfo('sam', 1).name).toBe('Sam');
    expect(voiceInfo('zz', 2).name).toBe('Jo');
    expect(elevenLabsVoiceId({ sam: 'a', jo: 'b' }, 'zz', 2)).toBe('b');
    expect(() => elevenLabsVoiceId({}, 'sam', 1)).toThrow();
  });
});
