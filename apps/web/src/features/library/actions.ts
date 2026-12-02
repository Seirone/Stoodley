import { getCourse, getNotes, getStudySet, listStudySets, type StoodleyClient, type StudySetOverview } from '@stoodley/core';

import type { NotesData } from './demo';

export interface NotesPageData extends NotesData {
  /** Sibling study sets from the same course, used for the Flashcards / Quiz me / podcast links. */
  siblings: StudySetOverview[];
}

/** Notes content plus course name, source material and the course's other study sets (no single query covers it). */
export async function loadNotes(client: StoodleyClient, id: string): Promise<NotesPageData> {
  const [notes, full] = await Promise.all([getNotes(client, id), getStudySet(client, id)]);
  const [course, siblings] = await Promise.all([
    getCourse(client, notes.set.course_id).catch(() => null),
    listStudySets(client, { course_id: notes.set.course_id }).catch(() => [] as StudySetOverview[]),
  ]);
  const m = full.materials[0];
  return {
    ...notes,
    courseId: notes.set.course_id,
    courseName: course?.name ?? '',
    source: m ? { title: m.title, page_count: m.page_count } : null,
    siblings,
  };
}
