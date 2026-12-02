import type { FlashcardDraft } from '../../schemas';
import type { AdminClient } from '../../lib/supabase';
import { topicIdFor, ensureTopics } from '../../lib/topics';
import { deleteChildren, insertChildren, markReady, type SetRef } from './common';

export async function persistFlashcards(db: AdminClient, ref: SetRef, drafts: FlashcardDraft[]): Promise<number> {
  const topics = await ensureTopics(db, { userId: ref.userId, courseId: ref.courseId, names: drafts.map((d) => d.topic) });
  await deleteChildren(db, 'flashcards', ref.studySetId);
  await insertChildren(
    db,
    'flashcards',
    drafts.map((d, i) => ({
      user_id: ref.userId,
      study_set_id: ref.studySetId,
      topic_id: topicIdFor(topics, d.topic),
      position: i,
      front: d.front,
      back: d.back,
      explanation: d.explanation,
      memory_tip: d.memory_tip,
    })),
  );
  await markReady(db, ref.studySetId, drafts.length);
  return drafts.length;
}
