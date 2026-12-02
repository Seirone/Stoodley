import type { LessonPartDraft } from '../../schemas';
import type { AdminClient } from '../../lib/supabase';
import { deleteChildren, insertChildren, markReady, type SetRef } from './common';

export async function persistLesson(db: AdminClient, ref: SetRef, drafts: LessonPartDraft[]): Promise<number> {
  await deleteChildren(db, 'lesson_parts', ref.studySetId);
  await insertChildren(
    db,
    'lesson_parts',
    drafts.map((d, i) => ({
      user_id: ref.userId,
      study_set_id: ref.studySetId,
      position: i,
      title: d.title,
      subtitle: d.subtitle,
      est_minutes: d.est_minutes,
      content: d.content,
    })),
  );
  await markReady(db, ref.studySetId, drafts.length);
  return drafts.length;
}
