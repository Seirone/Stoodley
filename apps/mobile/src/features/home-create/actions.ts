import {
  addTextMaterial,
  generateStudySets,
  updateNotificationSettings,
  uploadMaterial,
  type GenerationRequestInput,
  type GenerationResult,
  type NotificationSettings,
} from '@stoodley/core';
import { Platform } from 'react-native';

import { client } from '@/lib/client';
import { registerForPush } from '@/lib/push';
import { demoResolve, isDemo } from '@/lib/demo';

import { materialKindFor } from './helpers';
import type { BatchJob, PickedFile } from './types';

async function toBlob(f: PickedFile): Promise<Blob> {
  if (f.file) return f.file;
  const res = await fetch(f.uri);
  return res.blob();
}

/** Uploads device files to the course and returns the new material ids. Throws StoodleyError (quota, size) as is. */
export async function uploadPickedFiles(courseId: string, files: PickedFile[]): Promise<string[]> {
  if (isDemo) {
    await demoResolve(null, 600);
    return files.map((f) => `demo-${f.name}`);
  }
  const ids: string[] = [];
  for (const f of files) {
    const kind = materialKindFor(f.name, f.mimeType);
    const { material } = await uploadMaterial(client, {
      course_id: courseId,
      kind,
      title: f.name.replace(/\.[^.]+$/, ''),
      file: await toBlob(f),
      file_name: f.name,
      content_type: f.mimeType ?? undefined,
    });
    ids.push(material.id);
  }
  return ids;
}

export async function createTextNote(courseId: string, title: string, text: string): Promise<string> {
  if (isDemo) return demoResolve('demo-note');
  const m = await addTextMaterial(client, { course_id: courseId, title, text });
  return m.id;
}

export async function submitGeneration(input: GenerationRequestInput): Promise<GenerationResult> {
  if (isDemo) {
    return demoResolve({
      batch_id: 'demo-batch',
      items: input.outputs.map((o, i) => ({ study_set_id: `demo-set-${i}`, job_id: `demo-job-${i}`, kind: o.kind })),
    });
  }
  return generateStudySets(client, input);
}

/** Jobs of one batch. No core query lists jobs by batch yet, so this reads the table directly (RLS: own rows). */
export async function fetchBatchJobs(batchId: string, kinds: Map<string, BatchJob['kind']>): Promise<BatchJob[]> {
  const { data, error } = await client.from('jobs').select('id, status, progress').eq('batch_id', batchId);
  if (error) throw error;
  return (data ?? []).flatMap((j) => {
    const kind = kinds.get(j.id);
    return kind ? [{ job_id: j.id, kind, status: j.status, progress: j.progress }] : [];
  });
}

export type NotifyResult = 'on' | 'denied';

/** "Notify me when ready": asks for permission, registers this device and turns the study-set-ready push on. */
export async function enableReadyNotification(): Promise<NotifyResult> {
  if (isDemo || Platform.OS === 'web') {
    await demoResolve(null, 400);
    return 'on';
  }
  const token = await registerForPush();
  if (!token) return 'denied';
  await updateNotificationSettings(client, { notify_study_set_ready: true });
  return 'on';
}

export async function saveNotificationSetting(patch: Partial<Omit<NotificationSettings, 'timezone'>>): Promise<void> {
  if (isDemo) {
    await demoResolve(null, 150);
    return;
  }
  await updateNotificationSettings(client, patch);
}
