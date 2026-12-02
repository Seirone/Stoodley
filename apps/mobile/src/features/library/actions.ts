import { getCourse, getDeck, getNotes, getStudySet, reviewCard, type Flashcard, type ReviewRating, type StoodleyClient } from '@stoodley/core';

import { demoResolve, isDemo } from '@/lib/demo';

import type { DeckData, NotesData } from './demo';

/** Deck plus the course name for the subtitle (two small reads, one cache entry). */
export async function loadDeck(client: StoodleyClient, id: string): Promise<DeckData> {
  const deck = await getDeck(client, id);
  const course = await getCourse(client, deck.set.course_id).catch(() => null);
  return { ...deck, courseName: course?.name ?? '' };
}

/** Notes plus course name and source material title for the header line. */
export async function loadNotes(client: StoodleyClient, id: string): Promise<NotesData> {
  const [notes, full] = await Promise.all([getNotes(client, id), getStudySet(client, id)]);
  const course = await getCourse(client, notes.set.course_id).catch(() => null);
  return { ...notes, courseName: course?.name ?? '', sourceTitle: full.materials[0]?.title ?? null };
}

/** "Still learning" = Again (1), "Know it" = Good (3). */
export const RATING_STILL_LEARNING: ReviewRating = 1;
export const RATING_KNOW_IT: ReviewRating = 3;

export async function rateCard(client: StoodleyClient, card: Flashcard, rating: ReviewRating): Promise<void> {
  if (isDemo) {
    await demoResolve(true, 60);
    return;
  }
  await reviewCard(client, card, rating);
}
