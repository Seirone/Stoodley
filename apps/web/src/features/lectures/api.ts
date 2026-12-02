import {
  finishRecording,
  getDeck,
  getMaterial,
  getNotes,
  listBookmarks,
  listCourses,
  listMaterials,
  materialSignedUrl,
  startRecording,
  unwrap,
  unwrapList,
  type StoodleyClient,
} from '@stoodley/core';

import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';

import { DEMO_LECTURE_ID } from './demo';
import { youtubeIdOf } from './link';
import type { LectureRow, LinkedSet, MaterialBundle } from './types';

const LECTURE_KINDS = new Set(['recording', 'audio', 'video']);

/** Every recording, audio or video material across the learner's courses, newest first. */
export async function listLectures(c: StoodleyClient): Promise<LectureRow[]> {
  const courses = await listCourses(c);
  const perCourse = await Promise.all(
    courses.map(async (course) => (await listMaterials(c, course.id)).filter((m) => LECTURE_KINDS.has(m.kind)).map((material) => ({ material, course: { id: course.id, name: course.name, color: course.color } }))),
  );
  return perCourse.flat().sort((a, b) => b.material.created_at.localeCompare(a.material.created_at));
}

/** Material plus the study sets generated from it (notes, cards, quiz), its bookmarks and a playable URL. */
export async function getMaterialBundle(c: StoodleyClient, materialId: string): Promise<MaterialBundle> {
  const material = await getMaterial(c, materialId);
  const [course, links, bookmarks] = await Promise.all([
    c.from('courses').select('id,name,color').eq('id', material.course_id).single().then((r) => unwrap(r)),
    c.from('study_set_materials').select('study_set_id').eq('material_id', materialId).then((r) => unwrapList(r)),
    listBookmarks(c, materialId),
  ]);
  let sets: LinkedSet[] = [];
  if (links.length > 0) {
    sets = unwrapList(
      await c
        .from('study_sets')
        .select('id,kind,status,item_count,title')
        .in(
          'id',
          links.map((l) => l.study_set_id),
        ),
    );
  }
  const notesSet = sets.find((s) => s.kind === 'notes' && s.status === 'ready');
  const cardsSet = sets.find((s) => s.kind === 'flashcards' && s.status === 'ready');
  const [notes, cards, audioUrl] = await Promise.all([
    notesSet ? getNotes(c, notesSet.id).then((r) => r.content) : Promise.resolve(null),
    cardsSet ? getDeck(c, cardsSet.id).then((r) => r.cards.map((k) => ({ id: k.id, front: k.front, back: k.back }))) : Promise.resolve([]),
    mediaUrl(c, material),
  ]);
  return { material, course, sets, notes, bookmarks, cards, audioUrl, startSeconds: 0, startSpeed: 1 };
}

/** Link materials play from source_url (YouTube is embedded by the screen); uploads need a signed storage URL. */
async function mediaUrl(c: StoodleyClient, material: { id: string; status: string; storage_path: string | null; source_url?: string | null }): Promise<string | null> {
  if (material.source_url) return youtubeIdOf(material.source_url) ? null : material.source_url;
  return material.status === 'ready' && material.storage_path ? materialSignedUrl(c, material.id).catch(() => null) : null;
}

/** Creates the recording row (so bookmarks have a material) and returns its id. */
export async function beginRecording(courseId: string, title: string): Promise<string> {
  if (isDemo) return demoResolve(DEMO_LECTURE_ID, 150);
  return (await startRecording(client, courseId, title)).id;
}

/** Uploads the recorded audio and queues transcription + notes. */
export async function endRecording(materialId: string, blob: Blob | null, seconds: number): Promise<void> {
  if (isDemo) return demoResolve(undefined, 500);
  if (!blob) throw new Error('The recording could not be saved.');
  await finishRecording(client, materialId, blob, seconds, { content_type: blob.type || 'audio/webm', file_name: 'lecture.webm' });
}

/** True in demo mode: recording and audio playback are simulated because there is no backend audio. */
export const SIMULATE_MEDIA = isDemo;
