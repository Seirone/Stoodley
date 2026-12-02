import { archiveCourse, createCourse, removeCourse, removeExam, updateCourse, upsertExam, type CourseFormInput, type ExamFormInput } from '@stoodley/core';

import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';

export interface ExamDraft {
  /** Present when the exam already exists. */
  id?: string;
  name: string;
  starts_at: string;
  has_time: boolean;
  score_percent?: number | null;
}

export interface SaveCourseArgs {
  courseId?: string;
  form: CourseFormInput;
  exams: ExamDraft[];
  removedExamIds: string[];
  addToPlanner: boolean;
  countdownReminders: boolean;
}

/** Create or update the course, then its exams. Returns the course id. */
export async function saveCourse(args: SaveCourseArgs): Promise<string> {
  if (isDemo) return demoResolve(args.courseId ?? 'c-bio');
  const course = args.courseId ? await updateCourse(client, args.courseId, args.form) : await createCourse(client, args.form);
  for (const id of args.removedExamIds) await removeExam(client, id);
  for (const e of args.exams) {
    const input: ExamFormInput = {
      id: e.id,
      course_id: course.id,
      name: e.name,
      starts_at: e.starts_at,
      has_time: e.has_time,
      score_percent: e.score_percent,
      add_to_planner: args.addToPlanner,
      countdown_reminders: args.countdownReminders,
    };
    await upsertExam(client, input);
  }
  return course.id;
}

export async function deleteCourse(courseId: string): Promise<void> {
  if (isDemo) return demoResolve(undefined);
  await removeCourse(client, courseId);
}

export async function setCourseArchived(courseId: string, archived: boolean): Promise<void> {
  if (isDemo) return demoResolve(undefined);
  await archiveCourse(client, courseId, archived);
}
