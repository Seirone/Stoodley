import type { StoodleyClient } from '../client';
import { plannerSessionPatchSchema, plannerSessionSchema, type PlannerSessionInput, type PlannerSessionPatch } from '../schemas';
import type { StudyPlan } from '../plan';
import type { Exam, StudySession } from '../types';
import { check, parseInput, unwrap, unwrapList, unwrapMaybe } from './_util';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export interface PlannerRange {
  sessions: StudySession[];
  /** Exams whose start falls inside the range (to mark exam days). */
  exams: Exam[];
}

/** Sessions between two local days (inclusive, YYYY-MM-DD) plus exams in the range. */
export async function getPlannerRange(client: StoodleyClient, fromDay: string, toDay: string): Promise<PlannerRange> {
  const sessions = unwrapList(
    await client
      .from('study_sessions')
      .select('*')
      .gte('day', fromDay)
      .lte('day', toDay)
      .order('day')
      .order('start_time', { nullsFirst: false }),
  );
  // Exams are timestamptz; widen by a day each side so local-day boundaries never drop one. Callers filter by local day.
  const lo = new Date(`${fromDay}T00:00:00Z`);
  lo.setUTCDate(lo.getUTCDate() - 1);
  const hi = new Date(`${toDay}T23:59:59Z`);
  hi.setUTCDate(hi.getUTCDate() + 1);
  const exams = unwrapList(
    await client.from('exams').select('*').gte('starts_at', lo.toISOString()).lte('starts_at', hi.toISOString()).order('starts_at'),
  );
  return { sessions, exams };
}

/** `month` is 1-12. */
export async function getPlannerMonth(client: StoodleyClient, year: number, month: number): Promise<PlannerRange> {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return getPlannerRange(client, `${year}-${pad(month)}-01`, `${year}-${pad(month)}-${pad(last)}`);
}

export async function getPlannerDay(client: StoodleyClient, day: string): Promise<PlannerRange> {
  return getPlannerRange(client, day, day);
}

export async function addSession(client: StoodleyClient, input: PlannerSessionInput): Promise<StudySession> {
  const v = parseInput(plannerSessionSchema, input);
  return unwrap(await client.from('study_sessions').insert(v).select('*').single());
}

export async function updateSession(client: StoodleyClient, id: string, patch: PlannerSessionPatch): Promise<StudySession> {
  const v = parseInput(plannerSessionPatchSchema, patch);
  return unwrap(await client.from('study_sessions').update(v).eq('id', id).select('*').single());
}

export async function removeSession(client: StoodleyClient, id: string): Promise<void> {
  check(await client.from('study_sessions').delete().eq('id', id));
}

export async function toggleSessionDone(client: StoodleyClient, id: string, done: boolean): Promise<StudySession> {
  return unwrap(
    await client
      .from('study_sessions')
      .update({ done, done_at: done ? new Date().toISOString() : null })
      .eq('id', id)
      .select('*')
      .single(),
  );
}

/** The learner's last planner run (header + insights), or null before the first one. */
export async function getStudyPlan(client: StoodleyClient): Promise<StudyPlan | null> {
  const row = unwrapMaybe(await client.from('study_plans').select('*').maybeSingle());
  return row ? (row as unknown as StudyPlan) : null;
}

/** "Re-plan" button: queues a global re-plan. Throws StoodleyError 'too_many_requests' (hint 'wait') within a minute. */
export async function requestReplan(client: StoodleyClient): Promise<{ job_id: string }> {
  const id = unwrap(await client.rpc('request_replan'));
  return { job_id: id };
}
