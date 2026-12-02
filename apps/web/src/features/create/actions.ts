import {
  addLinkMaterial,
  addTextMaterial,
  generateStudySets,
  uploadMaterial,
  type DbMaterialKind,
  type GenerationRequestInput,
  type GenerationResult,
} from '@stoodley/core';

import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';

import { DEMO_LINK_AUDIO_ID, DEMO_LINK_YOUTUBE_ID, demoGeneration } from './demo';

/** Uploads one browser File to a course and returns the material id. Throws StoodleyError (quota, size) as is. */
export async function uploadFile(courseId: string, file: File, kind: Exclude<DbMaterialKind, 'text' | 'recording'>, onProgress: (fraction: number) => void): Promise<string> {
  if (isDemo) {
    for (const f of [0.3, 0.6, 0.9]) {
      await demoResolve(null, 250);
      onProgress(f);
    }
    return `demo-${file.name}`;
  }
  const { material } = await uploadMaterial(
    client,
    { course_id: courseId, kind, title: file.name.replace(/\.[^.]+$/, ''), file, file_name: file.name, content_type: file.type || undefined },
    { onProgress },
  );
  return material.id;
}

export async function createTextNote(courseId: string, title: string, text: string): Promise<string> {
  if (isDemo) return demoResolve('demo-note');
  return (await addTextMaterial(client, { course_id: courseId, title, text })).id;
}

/** Adds a YouTube or direct media link to a course. Processing is queued by the server, as for uploads. */
export async function addLink(courseId: string, url: string, title: string, kind: 'youtube' | 'media'): Promise<string> {
  if (isDemo) return demoResolve(kind === 'youtube' ? DEMO_LINK_YOUTUBE_ID : DEMO_LINK_AUDIO_ID, 600);
  return (await addLinkMaterial(client, { courseId, url, title: title || undefined })).material.id;
}

export async function submitGeneration(input: GenerationRequestInput): Promise<GenerationResult> {
  if (isDemo) return demoResolve(demoGeneration(input.outputs.map((o) => o.kind)));
  return generateStudySets(client, input);
}
