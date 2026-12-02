import { concurrencyLimit } from '@trigger.dev/sdk';

/**
 * Shared Trigger.dev concurrency limits. Tasks reference these; never redefine them in a task file.
 * The SQL dispatcher sets each run's `concurrencyKey` (docs/ai-pipeline.md, "Dispatch"):
 *   process-material / grade-test-answer: the learner's user_id
 *   generate-study-set / generate-podcast: the job's batch_id
 */

/** Global cap on concurrent Claude-heavy runs, below the account's Anthropic rate limits. */
export const anthropicLimit = concurrencyLimit({ name: 'anthropic', total: 20 });

/**
 * One generation at a time per "Generate N study sets" batch, so the 2nd..Nth job reads the material
 * from the prompt cache the 1st job wrote instead of all of them writing it in parallel.
 */
export const generationBatchLimit = concurrencyLimit({ name: 'generation-batch', perKey: 1 });

type Limit = { perKey?: number; total?: number } | typeof anthropicLimit;

export const TASK_CONCURRENCY: {
  processMaterial: Limit;
  generate: Limit[];
  grade: Limit[];
  plan: Limit;
  notifications: Limit;
} = {
  /** Per learner 3 at a time (one upload burst cannot starve everyone), 20 overall. */
  processMaterial: { perKey: 3, total: 20 },
  /** generate-study-set AND generate-podcast (both keyed by batch_id). */
  generate: [{ total: 10 }, generationBatchLimit, anthropicLimit],
  grade: [{ perKey: 4, total: 20 }, anthropicLimit],
  /** generate-plan: keyed by user_id (SQL dispatcher); one re-plan at a time per learner. No Claude. */
  plan: { perKey: 1, total: 10 },
  /** notifications-drain / notifications-cron: one drain at a time (claims use SKIP LOCKED anyway). */
  notifications: { total: 1 },
};

/** Machines per task (see Trigger.dev machine presets). */
export const TASK_MACHINES = {
  processMaterial: 'medium-1x', // PDFs/PPTX up to 150 MB are parsed in memory; sharp for photos
  generate: 'small-1x',
  generatePodcast: 'small-2x', // holds the MP3 parts in memory
  grade: 'small-1x',
  plan: 'small-1x',
  notifications: 'micro',
} as const;
