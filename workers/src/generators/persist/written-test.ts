import type { TestQuestionDraft } from '../../schemas';
import type { AdminClient } from '../../lib/supabase';
import { ensureTopics, topicIdFor } from '../../lib/topics';
import { deleteChildren, insertChildren, markReady, type SetRef } from './common';

export async function persistWrittenTest(db: AdminClient, ref: SetRef, drafts: TestQuestionDraft[]): Promise<number> {
  const topics = await ensureTopics(db, { userId: ref.userId, courseId: ref.courseId, names: drafts.map((d) => d.topic) });
  await deleteChildren(db, 'test_questions', ref.studySetId);
  await insertChildren(
    db,
    'test_questions',
    drafts.map((d, i) => ({
      user_id: ref.userId,
      study_set_id: ref.studySetId,
      topic_id: topicIdFor(topics, d.topic),
      position: i,
      prompt: d.prompt,
      points: d.points,
      hint: d.hint,
      model_answer: d.model_answer,
      rubric: d.rubric,
    })),
  );
  await markReady(db, ref.studySetId, drafts.length);
  return drafts.length;
}
