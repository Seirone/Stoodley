import type { JobKind } from './jobs';

/**
 * Cross-builder contracts. Changing anything here is an architecture change (update docs/ai-pipeline.md).
 */

/**
 * Trigger.dev task ids. The SQL dispatcher (private.job_task_id in the dispatch migration) maps
 * jobs to these exact strings; taskIdForJob below is its TypeScript mirror and is tested against it.
 */
export const TASK_IDS = {
  processMaterial: 'process-material',
  generateStudySet: 'generate-study-set',
  generatePodcast: 'generate-podcast',
  gradeTestAnswer: 'grade-test-answer',
  generatePlan: 'generate-plan',
} as const;
export type TaskId = (typeof TASK_IDS)[keyof typeof TASK_IDS];

/**
 * Tasks that are not job kinds (no jobs row): push notifications (docs/product-logic.md section 7).
 * `notifications-drain` is also POSTed by private.poke_notifications() in SQL; keep the string in sync.
 */
// Kept on ONE line on purpose: supabase/tests/dispatch.test.mjs parses `key: 'id',` lines of this file as TASK_IDS.
// drain: sends every pending notification_log row (SQL pokes + cron). cron: schedules.task every 5 min (drain + receipts).
export const NOTIFICATION_TASK_IDS = { drain: 'notifications-drain', cron: 'notifications-cron' } as const;

/** null = not dispatched to Trigger.dev (tutor replies are produced by the apps/web streaming route). */
export function taskIdForJob(kind: JobKind, input: { kind?: unknown } | null | undefined): TaskId | null {
  switch (kind) {
    case 'process_material':
      return TASK_IDS.processMaterial;
    case 'generate_study_set':
      return input?.kind === 'podcast' ? TASK_IDS.generatePodcast : TASK_IDS.generateStudySet;
    case 'grade_test_answer':
      return TASK_IDS.gradeTestAnswer;
    case 'generate_plan':
      return TASK_IDS.generatePlan;
    case 'tutor_reply':
      return null;
  }
}

/** One transcript segment, as stored in materials.transcript (docs/database.md 2.3). */
export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

/** What the transcription module returns to the ingest worker. */
export interface TranscriptionResult {
  segments: TranscriptSegment[];
  /** Real media duration measured by Deepgram (metadata.duration), seconds. */
  durationSeconds: number;
  /** Detected or requested language (BCP-47), when known. */
  language: string | null;
  /** Deepgram request id, for support/debugging. */
  requestId: string | null;
}

/** A chunk ready to embed and insert into material_chunks (ingest owns producing these). */
export interface ChunkDraft {
  chunkIndex: number;
  content: string;
  /** PDF page / slide / photo number (1-based) or null. */
  page: number | null;
  startSeconds: number | null;
  endSeconds: number | null;
  tokenCount: number;
}

/** Chunking limits (ingest). Chunks never overlap and never cross a page/slide boundary. */
export const CHUNKING = {
  targetChars: 1600,
  maxChars: 2400,
  /** Transcript chunks also close after this many seconds of speech. */
  maxSeconds: 120,
  /** Hard cap per material; beyond it the material is processed but truncated (logged). */
  maxChunksPerMaterial: 2000,
} as const;

/** Rough token estimate used for token_count and budgets (no tokenizer call). */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);
