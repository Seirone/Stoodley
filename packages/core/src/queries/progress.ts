import type { StoodleyClient } from '../client';
import { StoodleyError } from '../errors';
import type { Dashboard, Progress, StudyActivity } from '../types';
import { unwrap } from './_util';

export async function getDashboard(client: StoodleyClient): Promise<Dashboard> {
  return unwrap(await client.rpc('get_dashboard')) as unknown as Dashboard;
}

export async function getProgress(client: StoodleyClient, args: { days?: number; course_id?: string } = {}): Promise<Progress> {
  const days = args.days ?? 7;
  if (!Number.isInteger(days) || days < 1 || days > 366) throw new StoodleyError('invalid_days', 'invalid_days');
  return unwrap(await client.rpc('get_progress', { p_days: days, p_course_id: args.course_id })) as unknown as Progress;
}

/** Study timer: send elapsed whole minutes (1-240) when a study screen closes. */
export async function logStudyTime(client: StoodleyClient, minutes: number): Promise<StudyActivity> {
  const m = Math.round(minutes);
  if (m < 1) throw new StoodleyError('invalid_minutes', 'invalid_minutes');
  return unwrap(await client.rpc('log_study_time', { p_minutes: Math.min(m, 240) }));
}

// Subscription / usage helpers moved to ./usage.ts (Phase 3, usage builder).
