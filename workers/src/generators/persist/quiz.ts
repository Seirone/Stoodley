import type { QuizQuestionDraft } from '../../schemas';
import type { AdminClient } from '../../lib/supabase';
import { ensureTopics, topicIdFor } from '../../lib/topics';
import { deleteChildren, insertChildren, markReady, type SetRef } from './common';

export async function persistQuiz(db: AdminClient, ref: SetRef, drafts: QuizQuestionDraft[]): Promise<number> {
  const topics = await ensureTopics(db, { userId: ref.userId, courseId: ref.courseId, names: drafts.map((d) => d.topic) });
  await deleteChildren(db, 'quiz_questions', ref.studySetId);
  await insertChildren(
    db,
    'quiz_questions',
    drafts.map((d, i) => ({
      user_id: ref.userId,
      study_set_id: ref.studySetId,
      topic_id: topicIdFor(topics, d.topic),
      position: i,
      prompt: d.prompt,
      choices: [...d.choices], // jsonb array
      correct_index: d.correct_index,
      explanation: d.explanation,
      source_material_id: d.source_material_id,
      source_page: d.source_page,
      source_label: d.source_label,
    })),
  );
  await markReady(db, ref.studySetId, drafts.length);
  return drafts.length;
}
