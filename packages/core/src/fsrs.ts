import { DefaultScheduler } from 'ts-fsrs';
import type { Flashcard, FsrsCardJson, FsrsReviewLogJson } from './types';

/**
 * FSRS scheduling with ts-fsrs 6 (docs/product-logic.md section 6). Owner: planner builder (B).
 * The SIGNATURES below are frozen. NOTE (6.0.1): `scheduler.review` / `preview` take `grade` (not `rating`) as input;
 * only the revlog carries `rating`.
 *
 * One implementation for phone and web (works offline); `record_card_review` re-validates the result.
 * ts-fsrs 6: use `DefaultScheduler(FSRS_CONFIG)` (async, cache the promise). Its cards are camelCase
 * (dueAt, lastReviewAt, scheduledDays, learningStep, scheduleStatus, cardId) and must be mapped to / from the
 * snake_case DB columns. Verified mapping (ts-fsrs 6.0.1):
 *   input  card  = { cardId: row.id, stability, difficulty, state, reps, lapses,
 *                    scheduleStatus: state 0 'new' | 1,3 'learning' | 2 'review',
 *                    dueAt: new Date(row.due), lastReviewAt: row.last_review ? new Date(row.last_review) : null,
 *                    scheduledDays: row.scheduled_days, learningStep: row.learning_steps }
 *   output card  -> FsrsCardJson { due: dueAt, stability, difficulty, scheduled_days: scheduledDays,
 *                    learning_steps: learningStep, reps, lapses, state, last_review: lastReviewAt, elapsed_days: 0 }
 *   output revlog (the PRE-review state) -> FsrsReviewLogJson { rating, state, due: dueAt, stability, difficulty,
 *                    scheduled_days: scheduledDays, learning_steps: learningStep, review: reviewTime,
 *                    elapsed_days: 0, last_elapsed_days: 0 }
 */

/** Pinned scheduler options. Changing them changes every learner's intervals: bump FSRS_CONFIG_VERSION. */
export const FSRS_CONFIG = {
  version: 'FSRS-6',
  desiredRetention: 0.9,
  maximumInterval: 365,
  learningSteps: ['1m', '10m'],
  relearningSteps: ['10m'],
  enableShortTerm: true,
  /** Off: deterministic, so the server can bound-check the result and tests are stable. */
  enableFuzz: false,
} as const;
export const FSRS_CONFIG_VERSION = 1;

/** 1 Again, 2 Hard, 3 Good, 4 Easy (the four buttons). */
export type ReviewRating = 1 | 2 | 3 | 4;

export interface ScheduledReview {
  /** New card state, JSON-ready for record_card_review(p_next). */
  next: FsrsCardJson;
  /** Review log, JSON-ready for record_card_review(p_log). */
  log: FsrsReviewLogJson;
}

export interface IntervalPreview {
  due: string;
  /** Short label for the button: "<1m", "10m", "1d", "3d", "2mo". */
  label: string;
}

const GRADES: ReviewRating[] = [1, 2, 3, 4];
const STATES = [0, 1, 2, 3] as const;

type Scheduler = Awaited<ReturnType<typeof createScheduler>>;
function createScheduler() {
  return DefaultScheduler({
    version: FSRS_CONFIG.version,
    desiredRetention: FSRS_CONFIG.desiredRetention,
    maximumInterval: FSRS_CONFIG.maximumInterval,
    learningSteps: [...FSRS_CONFIG.learningSteps],
    relearningSteps: [...FSRS_CONFIG.relearningSteps],
    enableShortTerm: FSRS_CONFIG.enableShortTerm,
    enableFuzz: FSRS_CONFIG.enableFuzz,
  });
}

let schedulerPromise: Promise<Scheduler> | undefined;
function scheduler(): Promise<Scheduler> {
  schedulerPromise ??= createScheduler().catch((err) => {
    schedulerPromise = undefined; // do not cache a failure
    throw err;
  });
  return schedulerPromise;
}

type Status = 'new' | 'learning' | 'review';
function statusOf(state: number): Status {
  return state === 0 ? 'new' : state === 2 ? 'review' : 'learning';
}

function toFsrsCard(card: Flashcard) {
  return {
    cardId: card.id,
    stability: card.stability,
    difficulty: card.difficulty,
    state: card.state as 0 | 1 | 2 | 3,
    reps: card.reps,
    lapses: card.lapses,
    scheduleStatus: statusOf(card.state),
    dueAt: new Date(card.due),
    lastReviewAt: card.last_review ? new Date(card.last_review) : null,
    scheduledDays: card.scheduled_days,
    learningStep: card.learning_steps,
  };
}

function toState(n: number): 0 | 1 | 2 | 3 {
  return (STATES as readonly number[]).includes(n) ? (n as 0 | 1 | 2 | 3) : 0;
}

interface FsrsCardOut {
  dueAt: Date;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningStep: number;
  reps: number;
  lapses: number;
  state: number;
  lastReviewAt: Date | null;
}
interface FsrsRevlogOut extends Omit<FsrsCardOut, 'reps' | 'lapses' | 'lastReviewAt'> {
  rating: number;
  reviewTime: Date;
}

function mapOutput(card: FsrsCardOut, revlog: FsrsRevlogOut): ScheduledReview {
  return {
    next: {
      due: card.dueAt.toISOString(),
      stability: card.stability,
      difficulty: card.difficulty,
      elapsed_days: 0,
      scheduled_days: card.scheduledDays,
      learning_steps: card.learningStep,
      reps: card.reps,
      lapses: card.lapses,
      state: toState(card.state),
      last_review: card.lastReviewAt ? card.lastReviewAt.toISOString() : null,
    },
    log: {
      rating: revlog.rating as ReviewRating,
      state: toState(revlog.state),
      due: revlog.dueAt.toISOString(),
      stability: revlog.stability,
      difficulty: revlog.difficulty,
      elapsed_days: 0,
      last_elapsed_days: 0,
      scheduled_days: revlog.scheduledDays,
      learning_steps: revlog.learningStep,
      review: revlog.reviewTime.toISOString(),
    },
  };
}

/** Schedule one review of a stored card. Pure (no network). */
export async function scheduleReview(card: Flashcard, rating: ReviewRating, now: Date = new Date()): Promise<ScheduledReview> {
  if (!GRADES.includes(rating)) throw new RangeError(`fsrs: invalid rating ${String(rating)}`);
  const s = await scheduler();
  const out = s.review({ card: toFsrsCard(card), now, grade: rating });
  return mapOutput(out.card as FsrsCardOut, out.revlog as FsrsRevlogOut);
}

/** What each button would schedule (for the button labels). */
export async function previewIntervals(card: Flashcard, now: Date = new Date()): Promise<Record<ReviewRating, IntervalPreview>> {
  const s = await scheduler();
  const result = {} as Record<ReviewRating, IntervalPreview>;
  for (const item of s.preview({ card: toFsrsCard(card), now })) {
    const due = (item.card as FsrsCardOut).dueAt;
    result[item.grade as ReviewRating] = { due: due.toISOString(), label: formatInterval(due.getTime() - now.getTime()) };
  }
  return result;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Human label for an interval in milliseconds ("<1m", "10m", "5h", "3d", "2mo", "1y"). */
export function formatInterval(ms: number): string {
  if (!Number.isFinite(ms) || ms < MINUTE) return '<1m';
  const minutes = Math.round(ms / MINUTE);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(ms / HOUR);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(ms / DAY);
  if (days < 30) return `${days}d`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo`;
  return `${Math.max(1, Math.round(days / 365))}y`;
}
