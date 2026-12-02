import type { StoodleyClient } from '../client';
import { StoodleyError } from '../errors';
import { scheduleReview, type ReviewRating } from '../fsrs';
import { flashcardFormSchema, type FlashcardFormInput } from '../schemas';
import type { Flashcard, FsrsCardJson, FsrsReviewLogJson, StudySet } from '../types';
import { check, parseInput, toJson, unwrap, unwrapList } from './_util';

export interface DeckCounts {
  new: number;
  learning: number;
  known: number;
  due: number;
}

/** state: 0 New, 1 Learning, 2 Review (known), 3 Relearning (counted as learning). */
export function countCards(cards: Flashcard[], now: Date = new Date()): DeckCounts {
  const counts: DeckCounts = { new: 0, learning: 0, known: 0, due: 0 };
  const t = now.getTime();
  for (const c of cards) {
    if (c.state === 0) counts.new++;
    else if (c.state === 2) counts.known++;
    else counts.learning++;
    if (c.state !== 0 && new Date(c.due).getTime() <= t) counts.due++;
  }
  return counts;
}

export async function getDeck(
  client: StoodleyClient,
  setId: string,
): Promise<{ set: StudySet; cards: Flashcard[]; counts: DeckCounts }> {
  const set = unwrap(await client.from('study_sets').select('*').eq('id', setId).single());
  const cards = unwrapList(await client.from('flashcards').select('*').eq('study_set_id', setId).order('position'));
  return { set, cards, counts: countCards(cards) };
}

export async function addCard(
  client: StoodleyClient,
  setId: string,
  input: FlashcardFormInput & { position?: number; topic_id?: string | null },
): Promise<Flashcard> {
  const { position, topic_id, ...form } = input;
  const v = parseInput(flashcardFormSchema, form);
  let pos = position;
  if (pos === undefined) {
    const last = unwrapList(
      await client.from('flashcards').select('position').eq('study_set_id', setId).order('position', { ascending: false }).limit(1),
    );
    pos = (last[0]?.position ?? -1) + 1;
  }
  return unwrap(
    await client
      .from('flashcards')
      .insert({ ...v, study_set_id: setId, position: pos, topic_id: topic_id ?? null })
      .select('*')
      .single(),
  );
}

export async function updateCard(client: StoodleyClient, cardId: string, patch: Partial<FlashcardFormInput>): Promise<Flashcard> {
  const v = parseInput(flashcardFormSchema.partial(), patch);
  return unwrap(await client.from('flashcards').update(v).eq('id', cardId).select('*').single());
}

export async function removeCard(client: StoodleyClient, cardId: string): Promise<void> {
  check(await client.from('flashcards').delete().eq('id', cardId));
}

/** Re-number cards to match the given id order. */
export async function reorderCards(client: StoodleyClient, orderedCardIds: string[]): Promise<void> {
  const results = await Promise.all(
    orderedCardIds.map((id, position) => client.from('flashcards').update({ position }).eq('id', id)),
  );
  for (const r of results) check(r);
}

function shuffled<T>(items: T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Study queue. mode 'unknown' skips cards already known (state 2). */
export async function getReviewQueue(
  client: StoodleyClient,
  setId: string,
  opts: { mode: 'all' | 'unknown'; shuffle?: boolean },
): Promise<Flashcard[]> {
  let q = client.from('flashcards').select('*').eq('study_set_id', setId);
  if (opts.mode === 'unknown') q = q.neq('state', 2);
  const cards = unwrapList(await q.order('position'));
  return opts.shuffle ? shuffled(cards) : cards;
}

/** Cards due now across all sets (or one set), oldest first. */
export async function getDueCards(client: StoodleyClient, opts: { setId?: string; limit?: number } = {}): Promise<Flashcard[]> {
  let q = client.from('flashcards').select('*').neq('state', 0).lte('due', new Date().toISOString());
  if (opts.setId) q = q.eq('study_set_id', opts.setId);
  return unwrapList(await q.order('due').limit(opts.limit ?? 100));
}

/** Build the ts-fsrs `Card` input (Date fields) from a stored row. */
export function cardToFsrs(card: Flashcard) {
  return {
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? new Date(card.last_review) : undefined,
  };
}

/**
 * Persist a review. Scheduling is computed by the caller with ts-fsrs (`fsrs.next(cardToFsrs(card), now, rating)`)
 * and both `next.card` and `next.log` are passed here; they are JSON-serialised (Date -> ISO) for the RPC.
 * The server rejects stale state ('invalid_review') when another device reviewed the card first.
 */
export async function recordCardReview(
  client: StoodleyClient,
  args: { card_id: string; next: FsrsCardJson | object; log: FsrsReviewLogJson | object; duration_ms?: number },
): Promise<Flashcard> {
  const rating = (args.log as { rating?: number }).rating;
  if (rating === undefined || rating < 1 || rating > 4) throw new StoodleyError('invalid_review', 'invalid_review');
  return unwrap(
    await client.rpc('record_card_review', {
      p_card_id: args.card_id,
      p_next: toJson(args.next),
      p_log: toJson(args.log),
      p_duration_ms: args.duration_ms,
    }),
  );
}

export type ReviewCardResult = { stale: false; card: Flashcard } | { stale: true; card: Flashcard };

/**
 * Review a card: `scheduleReview` (ts-fsrs, offline) + `recordCardReview`. When the server rejects the review as
 * 'invalid_review' (another device reviewed the card first, or the review is too old) the card is re-read and
 * returned with `stale: true` instead of throwing, so the UI can show the fresh state and move on.
 */
export async function reviewCard(
  client: StoodleyClient,
  card: Flashcard,
  rating: ReviewRating,
  opts: { durationMs?: number; now?: Date } = {},
): Promise<ReviewCardResult> {
  const { next, log } = await scheduleReview(card, rating, opts.now ?? new Date());
  try {
    const updated = await recordCardReview(client, { card_id: card.id, next, log, duration_ms: opts.durationMs });
    return { stale: false, card: updated };
  } catch (err) {
    if (err instanceof StoodleyError && err.code === 'invalid_review') {
      const fresh = unwrap(await client.from('flashcards').select('*').eq('id', card.id).single());
      return { stale: true, card: fresh };
    }
    throw err;
  }
}
