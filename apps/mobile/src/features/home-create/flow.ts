import type { DbStudySetKind } from '@stoodley/core';
import { useSyncExternalStore } from 'react';

/** State handed from Upload to Generate to Processing. A tiny module store: these screens are one linear flow. */
export interface Flow {
  courseId: string | null;
  courseName: string;
  materialIds: string[];
  /** Display names of the chosen files. */
  fileNames: string[];
  batchId: string | null;
  jobs: { job_id: string; kind: DbStudySetKind }[];
  /** Question count of the quiz output, for the Processing step label. */
  quizCount: number;
}

const initial: Flow = { courseId: null, courseName: '', materialIds: [], fileNames: [], batchId: null, jobs: [], quizCount: 15 };

let state: Flow = initial;
const listeners = new Set<() => void>();

export function getFlow(): Flow {
  return state;
}

export function setFlow(patch: Partial<Flow>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function resetFlow(): void {
  state = initial;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useFlow(): Flow {
  return useSyncExternalStore(subscribe, getFlow, getFlow);
}
