import type { LessonPart, StudySet, TutorMessage } from '@stoodley/core';

export interface TutorContext {
  course: { id: string; name: string; color: string };
  materialCount: number;
  lesson: { set: StudySet; parts: LessonPart[]; percent: number } | null;
}

export interface TutorThreadData {
  threadId: string | null;
  messages: TutorMessage[];
}
