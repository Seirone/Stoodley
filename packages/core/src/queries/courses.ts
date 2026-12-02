import type { StoodleyClient } from '../client';
import {
  courseFormSchema,
  courseUpdateSchema,
  examFormSchema,
  type CourseFormInput,
  type CourseUpdateInput,
  type ExamFormInput,
} from '../schemas';
import type { Course, CourseOverview, Exam, Topic } from '../types';
import { check, parseInput, unwrap, unwrapList } from './_util';

/** `archived`: false (default) = active courses, true = archived only, 'all' = both. */
export async function listCourses(client: StoodleyClient, args: { archived?: boolean | 'all' } = {}): Promise<CourseOverview[]> {
  let q = client.from('course_overview').select('*');
  const archived = args.archived ?? false;
  if (archived !== 'all') q = q.eq('is_archived', archived);
  return unwrapList(await q.order('created_at', { ascending: false })) as CourseOverview[];
}

export async function getCourse(client: StoodleyClient, id: string): Promise<CourseOverview & { exams: Exam[] }> {
  const overview = unwrap(await client.from('course_overview').select('*').eq('id', id).single()) as CourseOverview;
  const exams = await listExams(client, id);
  return { ...overview, exams };
}

export async function createCourse(client: StoodleyClient, input: CourseFormInput): Promise<Course> {
  const v = parseInput(courseFormSchema, input);
  return unwrap(await client.from('courses').insert(v).select('*').single());
}

export async function updateCourse(client: StoodleyClient, id: string, patch: CourseUpdateInput): Promise<Course> {
  const v = parseInput(courseUpdateSchema, patch);
  return unwrap(await client.from('courses').update(v).eq('id', id).select('*').single());
}

export async function archiveCourse(client: StoodleyClient, id: string, archived: boolean): Promise<Course> {
  return unwrap(await client.from('courses').update({ is_archived: archived }).eq('id', id).select('*').single());
}

export async function removeCourse(client: StoodleyClient, id: string): Promise<void> {
  check(await client.from('courses').delete().eq('id', id));
}

/* ---------- exams ---------- */

export async function listExams(client: StoodleyClient, courseId: string): Promise<Exam[]> {
  return unwrapList(await client.from('exams').select('*').eq('course_id', courseId).order('starts_at'));
}

/** Insert, or update when `id` is given. */
export async function upsertExam(client: StoodleyClient, input: ExamFormInput): Promise<Exam> {
  const v = parseInput(examFormSchema, input);
  if (v.id) {
    const { id, course_id: _course, ...patch } = v;
    return unwrap(await client.from('exams').update(patch).eq('id', id).select('*').single());
  }
  return unwrap(await client.from('exams').insert(v).select('*').single());
}

export async function removeExam(client: StoodleyClient, id: string): Promise<void> {
  check(await client.from('exams').delete().eq('id', id));
}

/* ---------- topics (server-extracted; read only) ---------- */

export async function listTopics(client: StoodleyClient, courseId: string): Promise<Topic[]> {
  return unwrapList(await client.from('topics').select('*').eq('course_id', courseId).order('name'));
}
