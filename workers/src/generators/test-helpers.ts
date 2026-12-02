import { randomUUID } from 'node:crypto';
import { claudeJson, createTestDeps, fakeRunContext, seedCourse, seedJob, type SeededCourse, type TestDeps } from '../lib/testing';
import { runJob } from '../lib/trigger/run-job';
import { generateStudySetJob } from './generate-study-set';

/** Shared fixtures for the generator tests (not shipped: only imported from *.test.ts). */
export type SetKind = 'notes' | 'flashcards' | 'quiz' | 'written_test' | 'lesson';

export interface Setup {
  deps: TestDeps;
  s: SeededCourse;
}

export function setup(): Setup {
  const deps = createTestDeps();
  return { deps, s: seedCourse(deps.fakes.db) };
}

/** A queued study set linked to the given materials, plus its queued job. */
export function seedSet(
  { deps, s }: Setup,
  args: { kind: SetKind; settings: Record<string, unknown>; materialIds?: string[]; batchId?: string; title?: string; difficulty?: string | null },
): { setId: string; jobId: string } {
  const db = deps.fakes.db;
  const materialIds = args.materialIds ?? [s.pdfId];
  const [set] = db.seed('study_sets', {
    user_id: s.userId,
    course_id: s.courseId,
    kind: args.kind,
    status: 'queued',
    title: args.title ?? 'Cellular respiration',
    difficulty: args.difficulty === undefined ? 'medium' : args.difficulty,
    settings: args.settings,
    content: null,
    item_count: 0,
    error: null,
  });
  const setId = String(set!.id);
  for (const materialId of materialIds) db.seed('study_set_materials', { study_set_id: setId, material_id: materialId, user_id: s.userId });
  const jobId = seedJob(db, {
    userId: s.userId,
    kind: 'generate_study_set',
    // Deliberately different from the real links: workers must use study_set_materials, not input.
    input: { study_set_id: setId, kind: args.kind, material_ids: [randomUUID()], settings: { ignored: true } },
    courseId: s.courseId,
    studySetId: setId,
    batchId: args.batchId,
  });
  return { setId, jobId };
}

/** Run a generate_study_set job the way the Trigger.dev task does. */
export function runGenerate(deps: TestDeps, jobId: string, attempt = 1) {
  return runJob({ kind: 'generate_study_set', jobId, ctx: fakeRunContext(attempt), db: deps.db }, (job) => generateStudySetJob(deps, job));
}

export const row = (deps: TestDeps, table: string, id: string) => deps.fakes.db.rows(table).find((r) => r.id === id);
export const childRows = (deps: TestDeps, table: string, setId: string) =>
  deps.fakes.db
    .rows(table)
    .filter((r) => r.study_set_id === setId)
    .sort((a, b) => Number(a.position) - Number(b.position));

const src = (page: number) => ({ material: 'M1', page, seconds: -1 });

export const notesResult = (sections = 3) => ({
  result: {
    kind: 'notes',
    summary: 'Cells turn glucose into ATP in three stages.',
    key_points: ['Glycolysis makes 2 ATP', 'Oxygen is the final electron acceptor'],
    sections: Array.from({ length: sections }, (_, i) => ({
      title: `Section ${i + 1}`,
      body: `- point ${i + 1}`,
      source: src(i + 1),
      exam_hint: i === 1 ? 'On the exam' : '',
    })),
    key_terms: [{ term: 'ATP', definition: 'The energy currency of the cell.' }],
  },
});

export const flashcardsResult = (n: number, topic = 'Glycolysis') => ({
  result: {
    kind: 'flashcards',
    cards: Array.from({ length: n }, (_, i) => ({
      front: `Front ${i + 1}`,
      back: `Back ${i + 1}`,
      explanation: i === 0 ? 'Because.' : '',
      memory_tip: i === 0 ? 'Spend 2, earn 4.' : '',
      topic: i % 2 === 0 ? topic : 'ATP yield',
    })),
  },
});

export const quizResult = (n: number) => ({
  result: {
    kind: 'quiz',
    questions: Array.from({ length: n }, (_, i) => ({
      prompt: `Question ${i + 1}?`,
      choices: ['A1', 'B1', 'C1', 'D1'].map((c) => `${c}-${i}`),
      correct_index: i % 4,
      explanation: 'Because.',
      topic: 'Krebs cycle',
      source: src(2),
    })),
  },
});

export const writtenTestResult = (n: number) => ({
  result: {
    kind: 'written_test',
    questions: Array.from({ length: n }, (_, i) => ({
      prompt: `Explain step ${i + 1}.`,
      points: 10,
      hint: i === 0 ? 'Think about oxygen.' : '',
      model_answer: 'Oxygen accepts electrons at the end of the chain.',
      rubric: [
        { point: 'Names oxygen', points: 5 },
        { point: 'Final electron acceptor', points: 5 },
      ],
      topic: 'Glycolysis',
    })),
  },
});

export const lessonResult = (parts = 3) => ({
  result: {
    kind: 'lesson',
    parts: Array.from({ length: parts }, (_, i) => ({
      title: `Part ${i + 1}`,
      subtitle: i === 0 ? 'Intro' : '',
      est_minutes: 8,
      topic: 'Glycolysis',
      blocks: [
        { type: 'paragraph', text: 'Cells **burn** glucose.' },
        { type: 'bullets', items: ['one', 'two'] },
      ],
      exam_tip: i === 0 ? 'Know the ATP yield.' : '',
      quick_check: { question: 'Where does glycolysis happen?', options: ['Cytoplasm', 'Nucleus'], answer_index: 0 },
    })),
  },
});

export { claudeJson };
