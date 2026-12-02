import { addSession, toggleSessionDone, updateSettings, type PlannerSessionInput, type SettingsPatch, type StoodleyClient, type StudySession } from '@stoodley/core';

import { demoResolve, isDemo } from '@/lib/demo';

import { demoPlanner } from './demo';

export async function addPlannerSession(client: StoodleyClient, input: PlannerSessionInput): Promise<StudySession> {
  if (isDemo) {
    const stamp = new Date().toISOString();
    const created: StudySession = {
      id: `demo-${Date.now()}`,
      user_id: 'demo',
      study_set_id: null,
      exam_id: null,
      start_time: null,
      ...input,
      done: false,
      done_at: null,
      is_generated: false,
      created_at: stamp,
      updated_at: stamp,
    } as StudySession;
    demoPlanner.sessions = [...demoPlanner.sessions, created];
    return demoResolve(created, 150);
  }
  return addSession(client, input);
}

export async function setSessionDone(client: StoodleyClient, id: string, done: boolean): Promise<void> {
  if (isDemo) {
    demoPlanner.sessions = demoPlanner.sessions.map((s) => (s.id === id ? { ...s, done } : s));
    await demoResolve(null, 100);
    return;
  }
  await toggleSessionDone(client, id, done);
}

export async function saveSettings(client: StoodleyClient, patch: SettingsPatch): Promise<void> {
  if (isDemo) {
    await demoResolve(null, 100);
    return;
  }
  await updateSettings(client, patch);
}
