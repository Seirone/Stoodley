import {
  StoodleyError,
  completeLessonPart,
  getLesson,
  listCourses,
  listMaterials,
  listMessages,
  listStudySets,
  listThreads,
  sendTutorMessage,
  type StoodleyClient,
  type TutorCitation,
} from '@stoodley/core';

import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';

import { DEMO_TUTOR_REPLY } from './demo';
import type { TutorContext, TutorThreadData } from './types';

/** Course (from ?course=, else the first one) plus its newest lesson, when it has one. */
export async function loadTutorContext(c: StoodleyClient, courseId: string | null, lessonId: string | null): Promise<TutorContext | null> {
  const courses = await listCourses(c);
  const course = courses.find((x) => x.id === courseId) ?? courses[0];
  if (!course) return null;
  const [materials, lessons] = await Promise.all([listMaterials(c, course.id), listStudySets(c, { course_id: course.id, kind: 'lesson' })]);
  const pick = lessons.find((l) => l.id === lessonId) ?? lessons.find((l) => l.status === 'ready');
  const lesson = pick ? await getLesson(c, pick.id) : null;
  return { course: { id: course.id, name: course.name, color: course.color }, materialCount: materials.length, lesson };
}

/** The most recent thread of a course with its messages. */
export async function loadTutorThread(c: StoodleyClient, courseId: string): Promise<TutorThreadData> {
  const threads = await listThreads(c, courseId);
  const t = threads[0];
  if (!t) return { threadId: null, messages: [] };
  return { threadId: t.id, messages: await listMessages(c, t.id) };
}

export interface TutorHandlers {
  onMeta?: (meta: { thread_id: string }) => void;
  onDelta?: (text: string) => void;
  onCitation?: (citation: TutorCitation) => void;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Sends one message to POST /api/tutor and streams the reply (simulated word by word in demo mode). */
export async function streamTutorReply(
  input: { courseId: string; threadId?: string; content: string },
  handlers: TutorHandlers,
  signal?: AbortSignal,
): Promise<void> {
  if (isDemo) {
    await sleep(250);
    handlers.onMeta?.({ thread_id: input.threadId ?? 'demo-thread' });
    for (const word of DEMO_TUTOR_REPLY.split(' ')) {
      if (signal?.aborted) return;
      await sleep(35);
      handlers.onDelta?.(`${word} `);
    }
    handlers.onCitation?.({ chunk_id: 1, material_id: 'demo-material', label: 'Lecture 7 slides', page: 12 });
    return;
  }
  if (typeof window === 'undefined') throw new StoodleyError('unknown', 'The tutor needs a browser.');
  await sendTutorMessage(
    client,
    { course_id: input.courseId, content: input.content, thread_id: input.threadId },
    { apiBaseUrl: window.location.origin, signal },
    handlers,
  );
}

export async function completePart(partId: string): Promise<void> {
  if (isDemo) return demoResolve(undefined, 150);
  await completeLessonPart(client, partId);
}
