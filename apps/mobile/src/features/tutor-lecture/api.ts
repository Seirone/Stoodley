import {
  LINK_ERROR_MESSAGES,
  StoodleyError,
  addBookmark,
  addLinkMaterial,
  classifyLink,
  completeLessonPart,
  deleteThread,
  finishRecording,
  generateStudySets,
  getDeck,
  getMaterial,
  getNotes,
  listBookmarks,
  materialSignedUrl,
  renameThread,
  savePodcastPosition,
  sendTutorMessage,
  startRecording,
  unwrap,
  unwrapList,
  uploadMaterial,
  type BinaryFile,
  type DbMaterialKind,
  type GenerationOutputInput,
  type PodcastStyle,
  type StoodleyClient,
  type TutorCitation,
} from '@stoodley/core';
import * as DocumentPicker from 'expo-document-picker';
import { File as FsFile } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';

import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';
import { friendlyError } from '@/lib/supabase';

import { DEMO_LECTURE_ID, DEMO_PODCAST_ID, DEMO_VIDEO_ID, DEMO_TUTOR_REPLY, type LinkedSet, type MaterialBundle } from './demo';

/** True in demo mode: playback and recording are simulated because there is no backend audio. */
export const SIMULATE_MEDIA = isDemo;

/** Origin of the web app that serves POST /api/tutor (set EXPO_PUBLIC_API_URL). */
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

/* ---------- tutor ---------- */

export interface TutorSendInput {
  courseId: string;
  threadId?: string;
  content: string;
}

export interface TutorHandlers {
  onMeta?: (meta: { thread_id: string }) => void;
  onDelta?: (text: string) => void;
  onCitation?: (citation: TutorCitation) => void;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Sends one message and streams the reply (simulated word by word in demo mode). */
export async function streamTutorReply(input: TutorSendInput, handlers: TutorHandlers, signal?: AbortSignal): Promise<void> {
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
  if (!API_BASE_URL) throw new StoodleyError('unknown', 'The tutor is not configured yet (EXPO_PUBLIC_API_URL is missing).');
  await sendTutorMessage(
    client,
    { course_id: input.courseId, content: input.content, thread_id: input.threadId },
    { apiBaseUrl: API_BASE_URL, fetch: expoFetch as unknown as typeof fetch, signal },
    handlers,
  );
}

export async function renameChat(threadId: string, title: string): Promise<void> {
  if (isDemo) return demoResolve(undefined, 150);
  await renameThread(client, threadId, title);
}

export async function removeChat(threadId: string): Promise<void> {
  if (isDemo) return demoResolve(undefined, 150);
  await deleteThread(client, threadId);
}

/* ---------- lesson ---------- */

export async function completePart(partId: string): Promise<void> {
  if (isDemo) return demoResolve(undefined, 150);
  await completeLessonPart(client, partId);
}

/* ---------- podcast ---------- */

export interface PodcastRequest {
  courseId: string;
  materialIds: string[];
  lengthMinutes: 5 | 10 | 20;
  style: PodcastStyle;
  focusTopics: string[];
  host1Voice?: string;
  host2Voice?: string;
}

/** Queues a podcast and returns the new study set id. Throws quota_exceeded on the Free plan. */
export async function requestPodcast(req: PodcastRequest): Promise<string> {
  if (isDemo) return demoResolve(DEMO_PODCAST_ID, 600);
  const res = await generateStudySets(client, {
    course_id: req.courseId,
    material_ids: req.materialIds,
    outputs: [
      {
        kind: 'podcast',
        settings: {
          length_minutes: req.lengthMinutes,
          style: req.style,
          focus_topics: req.focusTopics.length > 0 ? req.focusTopics : undefined,
          host1_voice: req.host1Voice,
          host2_voice: req.host2Voice,
        },
      },
    ],
  });
  const first = res.items[0];
  if (!first) throw new StoodleyError('unknown', 'No podcast was queued.');
  return first.study_set_id;
}

export async function savePosition(setId: string, seconds: number): Promise<void> {
  if (isDemo) return;
  await savePodcastPosition(client, setId, seconds);
}

/* ---------- recording ---------- */

export async function beginRecording(courseId: string, title: string): Promise<string> {
  if (isDemo) return demoResolve(DEMO_LECTURE_ID, 150);
  const m = await startRecording(client, courseId, title);
  return m.id;
}

export async function saveBookmark(materialId: string, atSeconds: number, label: string): Promise<void> {
  if (isDemo) return;
  await addBookmark(client, { material_id: materialId, at_seconds: atSeconds, label });
}

/** Reads a local file (native uri or web File) into something the upload functions accept. */
export async function readLocalFile(uri: string, file?: Blob): Promise<BinaryFile> {
  if (file) return file;
  return new FsFile(uri).arrayBuffer();
}

export async function endRecording(materialId: string, uri: string | null, seconds: number): Promise<void> {
  if (isDemo) return demoResolve(undefined, 500);
  if (!uri) throw new StoodleyError('upload_failed', 'The recording could not be saved on this device.');
  const bytes = await readLocalFile(uri);
  await finishRecording(client, materialId, bytes, seconds);
}

/* ---------- import (lectures, videos) ---------- */

export interface PickedFile {
  id: string;
  name: string;
  size: number | null;
  mime: string | null;
  uri: string;
  file?: Blob;
}

export type PickerKind = 'audio' | 'video' | 'slides' | 'media';

const PICKER_TYPES: Record<PickerKind, string[]> = {
  audio: ['audio/*'],
  video: ['video/*'],
  slides: ['application/pdf', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  media: ['audio/*', 'video/*'],
};

let pickSeq = 0;

/** Opens the system file picker; returns [] when cancelled. */
export async function pickFiles(kind: PickerKind): Promise<PickedFile[]> {
  const res = await DocumentPicker.getDocumentAsync({ type: PICKER_TYPES[kind], multiple: false, copyToCacheDirectory: true });
  if (res.canceled) return [];
  return res.assets.map((a) => ({
    id: `picked-${++pickSeq}`,
    name: a.name,
    size: a.size ?? null,
    mime: a.mimeType ?? null,
    uri: a.uri,
    file: a.file,
  }));
}

function materialKindOf(f: PickedFile): Exclude<DbMaterialKind, 'text'> {
  const mime = f.mime ?? '';
  const name = f.name.toLowerCase();
  if (mime.startsWith('audio/') || /\.(m4a|mp3|wav|aac)$/.test(name)) return 'audio';
  if (mime.startsWith('video/') || /\.(mp4|mov)$/.test(name)) return 'video';
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (/\.pptx?$/.test(name) || mime.includes('presentation')) return 'slides';
  return 'doc';
}

export type ImportOutput = 'notes' | 'flashcards' | 'quiz' | 'podcast';

function outputFor(o: ImportOutput): GenerationOutputInput {
  switch (o) {
    case 'notes':
      return { kind: 'notes', settings: {} };
    case 'flashcards':
      return { kind: 'flashcards', settings: { count: 24 } };
    case 'quiz':
      return { kind: 'quiz', settings: { question_count: 10, timed: false } };
    case 'podcast':
      return { kind: 'podcast', settings: { length_minutes: 10, style: 'casual_chat' } };
  }
}

export interface ImportRequest {
  courseId: string;
  title: string;
  files: PickedFile[];
  outputs: ImportOutput[];
  onProgress?: (done: number, total: number) => void;
}

/** Uploads every file, then queues the chosen study sets. Resolves with the id of the main (audio or video) material. */
export async function importMaterials(req: ImportRequest): Promise<{ materialId: string }> {
  if (isDemo) {
    req.onProgress?.(req.files.length, req.files.length);
    return demoResolve({ materialId: DEMO_LECTURE_ID }, 700);
  }
  const ids: { id: string; kind: DbMaterialKind }[] = [];
  for (let i = 0; i < req.files.length; i++) {
    const f = req.files[i]!;
    req.onProgress?.(i, req.files.length);
    const body = await readLocalFile(f.uri, f.file);
    const { material } = await uploadMaterial(client, {
      course_id: req.courseId,
      kind: materialKindOf(f),
      title: i === 0 ? req.title : f.name,
      file: body,
      file_name: f.name,
      content_type: f.mime ?? undefined,
    });
    ids.push({ id: material.id, kind: material.kind });
  }
  req.onProgress?.(req.files.length, req.files.length);
  if (req.outputs.length > 0 && ids.length > 0) {
    await generateStudySets(client, { course_id: req.courseId, material_ids: ids.map((m) => m.id), outputs: req.outputs.map(outputFor) });
  }
  const main = ids.find((m) => m.kind === 'audio' || m.kind === 'video' || m.kind === 'recording') ?? ids[0];
  if (!main) throw new StoodleyError('unknown', 'Nothing was uploaded.');
  return { materialId: main.id };
}

/* ---------- lecture results and video summary ---------- */

/** Material row plus the study sets generated from it (notes, cards, quiz), its bookmarks and a playable URL. */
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
  const [notes, deck, audioUrl] = await Promise.all([
    notesSet ? getNotes(c, notesSet.id).then((r) => r.content) : Promise.resolve(null),
    cardsSet ? getDeck(c, cardsSet.id).then((r) => r.cards.map((k) => ({ id: k.id, front: k.front, back: k.back }))) : Promise.resolve([]),
    material.status !== 'ready' ? Promise.resolve(null) : material.storage_path ? materialSignedUrl(c, materialId).catch(() => null) : Promise.resolve(material.source_url ?? null),
  ]);
  return { material, course, sets, notes, bookmarks, cards: deck, audioUrl };
}

/* ---------- link import ---------- */

/** Copy for the failure codes of addLinkMaterial and of a worker-failed link material (`materials.error`). */
export function linkErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? (e as { message?: string })?.message;
  switch (code) {
    case 'invalid_url':
      return LINK_ERROR_MESSAGES.invalid_url;
    case 'unsupported_link':
      return (e as { message?: string }).message || LINK_ERROR_MESSAGES.unsupported_link;
    case 'no_captions':
      return LINK_ERROR_MESSAGES.no_captions;
    case 'link_unavailable':
      return LINK_ERROR_MESSAGES.link_unavailable;
    case 'course_not_found':
      return 'That course could not be found. Pick another course and try again.';
    case 'too_many_jobs':
      return 'You already have several items processing. Try again in a few minutes.';
    case 'invalid_title':
      return 'That title is not valid. Try a shorter one.';
    case 'quota_exceeded':
      return 'You have used your free imports for now. Upgrade to add more.';
    case 'file_too_large':
      return 'That file is too large to import. Try a shorter one.';
    case 'empty_transcript':
      return 'We could not find any speech in this file, so there is nothing to turn into notes.';
    case 'transcription_failed':
      return 'We could not transcribe this file. Try again, or upload it instead.';
    case 'unsupported_file':
      return LINK_ERROR_MESSAGES.live_stream;
    default:
      return friendlyError(e);
  }
}

/** Learner copy for a failed material (`materials.error`), or null when it has no known code. */
export function failedMaterialMessage(error: string | null | undefined, isLink: boolean): string | null {
  if (!error) return null;
  const known = ['no_captions', 'link_unavailable', 'unsupported_file', 'file_too_large', 'empty_transcript', 'transcription_failed'];
  if (!known.includes(error)) return null;
  // unsupported_file on a link is a live stream; on an upload it is a wrong file type
  if (error === 'unsupported_file' && !isLink) return 'This file type is not supported. Upload an mp3, m4a, mp4 or similar file.';
  return linkErrorMessage({ code: error });
}

export interface AddedLink {
  materialId: string;
  kind: 'audio' | 'video';
}

/** Adds a pasted YouTube or direct audio/video link to a course. The worker then fetches and processes it. */
export async function addLink(input: { courseId: string; url: string }): Promise<AddedLink> {
  const link = classifyLink(input.url);
  if (!link.ok) throw new StoodleyError(link.error, link.message);
  if (isDemo) return demoResolve({ materialId: link.kind === 'audio' ? DEMO_LECTURE_ID : DEMO_VIDEO_ID, kind: link.kind }, 700);
  const { material } = await addLinkMaterial(client, { courseId: input.courseId, url: input.url });
  return { materialId: material.id, kind: link.kind };
}
