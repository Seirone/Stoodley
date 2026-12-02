import type { StoodleyClient } from '../client';
import type { LessonPart, StudySet } from '../types';
import { unwrap, unwrapList } from './_util';

export function lessonPercent(parts: Pick<LessonPart, 'completed_at'>[]): number {
  if (parts.length === 0) return 0;
  return Math.round((100 * parts.filter((p) => p.completed_at).length) / parts.length);
}

export async function getLesson(
  client: StoodleyClient,
  setId: string,
): Promise<{ set: StudySet; parts: LessonPart[]; percent: number }> {
  const set = unwrap(await client.from('study_sets').select('*').eq('id', setId).single());
  const parts = unwrapList(
    await client.from('lesson_parts').select('*').eq('study_set_id', setId).order('position'),
  ) as unknown as LessonPart[];
  return { set, parts, percent: lessonPercent(parts) };
}

export async function completeLessonPart(client: StoodleyClient, partId: string): Promise<LessonPart> {
  const row = unwrap(
    await client.from('lesson_parts').update({ completed_at: new Date().toISOString() }).eq('id', partId).select('*').single(),
  );
  return row as unknown as LessonPart;
}
