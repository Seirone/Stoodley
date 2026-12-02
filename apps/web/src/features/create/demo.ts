import type { GenerationResult } from '@stoodley/core';

import { isDemo } from '@/lib/demo';

import { DEMO_YT_ID } from '../lectures/demo';

import type { UploadItem } from './types';

/** The two rows drawn in the design: one uploaded, one at 72%. */
export const demoUploads: UploadItem[] = [
  { id: 'demo-1', name: 'Lecture 12 – Cellular Respiration.pdf', ext: 'PDF', tone: 'pink', meta: '4.2 MB · 46 pages', status: 'uploaded', progress: 1, materialId: 'demo-m1' },
  { id: 'demo-2', name: 'Week 6 Slides – Krebs Cycle.pptx', ext: 'PPT', tone: 'coral', meta: '8.9 MB · 32 slides', status: 'uploading', progress: 0.72, materialId: null },
];

/** Demo addLinkMaterial resolves these lecture fixtures (see features/lectures/demo.ts). */
export const DEMO_LINK_YOUTUBE_ID = DEMO_YT_ID;
export const DEMO_LINK_AUDIO_ID = '80000000-0000-4000-8000-000000000003';

export function demoGeneration(kinds: string[]): GenerationResult {
  return {
    batch_id: 'demo-batch',
    items: kinds.map((kind, i) => ({ study_set_id: `demo-set-${i}`, job_id: `demo-job-${i}`, kind })),
  } as GenerationResult;
}

/** Starting rows: the design two files in demo mode, none in a real session. */
export const initialUploads: UploadItem[] = isDemo ? demoUploads : [];
