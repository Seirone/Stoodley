import {
  createCourse,
  getCourse,
  getMaterial,
  listCourses,
  listMaterials,
  listStudySets,
  removeCourse,
  removeExam,
  updateCourse,
  upsertExam,
  type CourseFormInput,
  type CourseOverview,
  type Exam,
  type ExamFormInput,
  type Material,
  type MaterialWithTranscript,
  type StoodleyClient,
  type StudySetOverview,
} from '@stoodley/core';

import { useQuery, type QueryResult } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';

import { demoCourseDetail, demoCourseList, demoMaterialDetail, demoMaterials, demoStudySets } from './demo';

/* ---------- reads ---------- */

/** Active and archived courses in one request; the list screen filters locally. */
export function useCourses(): QueryResult<CourseOverview[]> {
  return useQuery(['courses', 'all'], (c: StoodleyClient) => listCourses(c, { archived: 'all' }), { demo: demoCourseList });
}

export function useCourse(courseId: string, enabled = true): QueryResult<CourseOverview & { exams: Exam[] }> {
  return useQuery(['course', courseId], (c: StoodleyClient) => getCourse(c, courseId), { demo: () => demoCourseDetail(courseId), enabled });
}

export function useCourseStudySets(courseId: string): QueryResult<StudySetOverview[]> {
  return useQuery(['course', courseId, 'sets'], (c: StoodleyClient) => listStudySets(c, { course_id: courseId }), { demo: demoStudySets });
}

export function useCourseMaterials(courseId: string): QueryResult<Material[]> {
  return useQuery(['course', courseId, 'materials'], (c: StoodleyClient) => listMaterials(c, courseId), { demo: demoMaterials });
}

export function useMaterial(materialId: string): QueryResult<MaterialWithTranscript> {
  return useQuery(['material', materialId], (c: StoodleyClient) => getMaterial(c, materialId), { demo: () => demoMaterialDetail(materialId) });
}

/* ---------- writes (demo-aware; components never branch on isDemo) ---------- */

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
