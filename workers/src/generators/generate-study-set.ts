import type { Json } from '@stoodley/core';
import {
  flashcardSettingsSchema,
  lessonSettingsSchema,
  notesSettingsSchema,
  quizSettingsSchema,
  writtenTestSettingsSchema,
} from '@stoodley/core';
import type { z } from 'zod';
import { sumUsage, type CacheTtl, type UsageRecord } from '../lib/claude';
import type { WorkerDeps } from '../lib/deps';
import { permanent, transient } from '../lib/errors';
import { generateStudyOutput } from '../lib/generation';
import type { JobHandle } from '../lib/jobs';
import { budgetSources, loadSourceMaterials } from '../lib/sources';
import { listCourseTopics } from '../lib/topics';
import {
  flashcardsInstructions,
  lessonInstructions,
  notesInstructions,
  PROMPT_VERSION,
  quizInstructions,
  writtenTestInstructions,
  type Difficulty,
  type StudyLevel,
  type TaskContext,
} from '../prompts';
import { toFlashcardDrafts, toLessonPartDrafts, toNotesContent, toQuizQuestionDrafts, toTestQuestionDrafts } from '../schemas';
import type { SetRef } from './persist/common';
import { persistFlashcards } from './persist/flashcards';
import { persistLesson } from './persist/lesson';
import { persistNotes } from './persist/notes';
import { persistQuiz } from './persist/quiz';
import { persistWrittenTest } from './persist/written-test';

/** Accept a result when at least this share of the requested items is usable (docs/ai-pipeline.md 5.3). */
export const MIN_USABLE_SHARE = 0.6;

const KIND_LABEL = {
  notes: 'notes',
  flashcards: 'flashcards',
  quiz: 'quiz',
  written_test: 'written test',
  lesson: 'lesson',
} as const;
type StudyKind = keyof typeof KIND_LABEL;

const isStudyKind = (k: string): k is StudyKind => k in KIND_LABEL;

/** Rough expected output size (characters) per kind, used only to map streamed characters to progress. */
function expectedChars(kind: StudyKind, settings: Record<string, unknown>): number {
  switch (kind) {
    case 'notes':
      return 12_000;
    case 'flashcards':
      return Number(settings.count ?? 20) * 400;
    case 'quiz':
      return Number(settings.question_count ?? 10) * 800;
    case 'written_test':
      return Number(settings.question_count ?? 5) * 1_300;
    case 'lesson':
      return 16_000;
  }
}

function parseSettings<S extends z.ZodType>(schema: S, raw: unknown): z.infer<S> {
  const parsed = schema.safeParse(raw ?? {});
  if (!parsed.success) throw permanent('invalid_settings', `invalid settings: ${parsed.error.message.slice(0, 300)}`);
  return parsed.data;
}

function enoughItems(usable: number, requested: number, what: string): void {
  if (usable < Math.ceil(requested * MIN_USABLE_SHARE)) {
    throw transient('generation_failed', `only ${usable} of ${requested} ${what} were usable`);
  }
}

/**
 * generate_study_set (notes, flashcards, quiz, written_test, lesson). docs/ai-pipeline.md 5.3.
 * Everything is read from the DB (study set, material links); job.input only supplies the study set id.
 * Re-runnable: previous children are replaced.
 */
export async function generateStudySetJob(deps: WorkerDeps, job: JobHandle<'generate_study_set'>): Promise<Json> {
  const { db } = deps;
  if (job.input.kind === 'podcast') throw permanent('internal_error', 'podcast jobs are handled by generate-podcast');

  // 1. Load the authoritative rows.
  const { data: set, error: setError } = await db
    .from('study_sets')
    .select('id, user_id, course_id, kind, title, difficulty, settings')
    .eq('id', job.input.study_set_id)
    .maybeSingle();
  if (setError) throw new Error(`load study set: ${setError.message}`);
  if (!set) throw permanent('not_found', 'study set no longer exists');
  const kind: string = set.kind;
  if (!isStudyKind(kind)) throw permanent('internal_error', `generate-study-set cannot build a ${kind}`);
  const ref: SetRef = { userId: set.user_id, studySetId: set.id, courseId: set.course_id };

  await job.progress(2, 'Reading your materials', { force: true });

  const [{ data: course }, { data: profile }, { data: links, error: linkError }, topics] = await Promise.all([
    db.from('courses').select('name').eq('id', set.course_id).maybeSingle(),
    db.from('profiles').select('study_level').eq('id', set.user_id).maybeSingle(),
    db.from('study_set_materials').select('material_id').eq('study_set_id', set.id),
    listCourseTopics(db, set.course_id),
  ]);
  if (linkError) throw new Error(`load study set materials: ${linkError.message}`);

  let batchSize = 1;
  if (job.row.batch_id) {
    const { count } = await db.from('jobs').select('id', { count: 'exact', head: true }).eq('batch_id', job.row.batch_id);
    batchSize = Math.max(1, count ?? 1);
  }

  // 2. Validate settings for the kind.
  const rawSettings = (set.settings ?? {}) as Record<string, unknown>;
  const notesSettings = kind === 'notes' ? parseSettings(notesSettingsSchema, rawSettings) : undefined;
  const flashcardSettings = kind === 'flashcards' ? parseSettings(flashcardSettingsSchema, rawSettings) : undefined;
  const quizSettings = kind === 'quiz' ? parseSettings(quizSettingsSchema, rawSettings) : undefined;
  const testSettings = kind === 'written_test' ? parseSettings(writtenTestSettingsSchema, rawSettings) : undefined;
  const lessonSettings = kind === 'lesson' ? parseSettings(lessonSettingsSchema, rawSettings) : undefined;

  // 3. Sources: only ready materials; none -> permanent failure.
  const materialIds = (links ?? []).map((l) => l.material_id);
  const sources = budgetSources(await loadSourceMaterials(db, { userId: set.user_id, materialIds }));
  if (sources.length === 0) throw permanent('materials_failed', 'none of the selected materials is ready');

  const ctx: TaskContext = {
    title: set.title,
    difficulty: (set.difficulty ?? 'medium') as Difficulty,
    courseName: course?.name ?? 'Course',
    studyLevel: (profile?.study_level ?? null) as StudyLevel | null,
    existingTopics: topics.map((t) => t.name),
  };

  // 4. Generate (progress 10..85 from streamed characters).
  const stage = `Writing ${KIND_LABEL[kind]}`;
  await job.progress(10, stage, { force: true });
  const expected = expectedChars(kind, rawSettings);
  let pending: Promise<unknown> = Promise.resolve();
  const onOutputChars = (chars: number) => {
    const pct = 10 + Math.min(1, chars / expected) * 75;
    pending = pending.then(() => job.progress(pct, stage)).catch(() => undefined);
  };
  const call = { client: deps.claude, onUsage: deps.onUsage, onOutputChars, meta: { job_id: job.id } };
  const batch = { sources, batchSize };
  /** Flush streamed progress, then move to the saving stage. */
  const beginSaving = async () => {
    await pending;
    await job.progress(90, 'Saving', { force: true });
  };

  let usage: UsageRecord[];
  let cacheTtl: CacheTtl;
  let itemCount: number;

  switch (kind) {
    case 'notes': {
      const res = await generateStudyOutput({ kind, ...batch, instructions: notesInstructions(ctx, notesSettings!) }, call);
      ({ usage, cacheTtl } = res);
      const notes = toNotesContent(res.output, sources);
      if (notes.itemCount < 1) throw transient('generation_failed', 'notes had no usable sections');
      await beginSaving();
      itemCount = await persistNotes(deps.db, ref, notes);
      break;
    }
    case 'flashcards': {
      const s = flashcardSettings!;
      const res = await generateStudyOutput({ kind, ...batch, instructions: flashcardsInstructions(ctx, s) }, call);
      ({ usage, cacheTtl } = res);
      const drafts = toFlashcardDrafts(res.output, s.count);
      enoughItems(drafts.length, s.count, 'flashcards');
      await beginSaving();
      itemCount = await persistFlashcards(deps.db, ref, drafts);
      break;
    }
    case 'quiz': {
      const s = quizSettings!;
      const res = await generateStudyOutput({ kind, ...batch, instructions: quizInstructions(ctx, s) }, call);
      ({ usage, cacheTtl } = res);
      const drafts = toQuizQuestionDrafts(res.output, sources, s.question_count);
      enoughItems(drafts.length, s.question_count, 'questions');
      await beginSaving();
      itemCount = await persistQuiz(deps.db, ref, drafts);
      break;
    }
    case 'written_test': {
      const s = testSettings!;
      const res = await generateStudyOutput({ kind, ...batch, instructions: writtenTestInstructions(ctx, s) }, call);
      ({ usage, cacheTtl } = res);
      const drafts = toTestQuestionDrafts(res.output, s.question_count);
      enoughItems(drafts.length, s.question_count, 'questions');
      await beginSaving();
      itemCount = await persistWrittenTest(deps.db, ref, drafts);
      break;
    }
    case 'lesson': {
      const res = await generateStudyOutput({ kind, ...batch, instructions: lessonInstructions(ctx, lessonSettings!) }, call);
      ({ usage, cacheTtl } = res);
      const drafts = toLessonPartDrafts(res.output);
      if (drafts.length < 2) throw transient('generation_failed', `lesson had ${drafts.length} usable parts, need at least 2`);
      await beginSaving();
      itemCount = await persistLesson(deps.db, ref, drafts);
      break;
    }
  }

  return { item_count: itemCount, usage: sumUsage(usage), cache_ttl: cacheTtl, prompt_version: PROMPT_VERSION };
}
