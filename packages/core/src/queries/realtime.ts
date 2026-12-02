import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type { StoodleyClient } from '../client';
import type { Tables } from '../database.types';
import { StoodleyError } from '../errors';
import type { TestAnswer, TutorMessage } from '../types';

export type Unsubscribe = () => void;

/** Called with the channel status ('SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'). Refetch on re-subscribe. */
export type StatusCallback = (status: string) => void;

let channelSeq = 0;

function watch<R extends Record<string, unknown>>(
  client: StoodleyClient,
  table: 'jobs' | 'materials' | 'study_sets' | 'tutor_messages' | 'test_answers',
  filter: string,
  onChange: (payload: RealtimePostgresChangesPayload<R>) => void,
  onStatus?: StatusCallback,
): Unsubscribe {
  const channel = client
    .channel(`stoodley:${table}:${++channelSeq}`)
    .on<R>('postgres_changes', { event: '*', schema: 'public', table, filter }, onChange)
    .subscribe((status) => onStatus?.(status));
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    void client.removeChannel(channel);
  };
}

/** Build a PostgREST realtime filter from exactly the given column=value pairs. */
function filterOf(parts: Record<string, string | undefined>): string {
  const entries = Object.entries(parts).filter((e): e is [string, string] => !!e[1]);
  if (entries.length === 0) {
    throw new StoodleyError('validation', 'a realtime filter is required (keeps fan-out small)');
  }
  const [col, val] = entries[0]!;
  return `${col}=eq.${val}`;
}

export type JobChange = RealtimePostgresChangesPayload<Tables<'jobs'>>;
export type MaterialChange = RealtimePostgresChangesPayload<Tables<'materials'>>;
export type StudySetChange = RealtimePostgresChangesPayload<Tables<'study_sets'>>;

/** Job progress ("Building your study kit... 64%"). Filter by one of: job id, batch id, study set, material or user. */
export function watchJobs(
  client: StoodleyClient,
  filter: { job_id?: string; batch_id?: string; study_set_id?: string; material_id?: string; user_id?: string },
  onChange: (payload: JobChange) => void,
  onStatus?: StatusCallback,
): Unsubscribe {
  const f = filterOf({
    id: filter.job_id,
    batch_id: filter.batch_id,
    study_set_id: filter.study_set_id,
    material_id: filter.material_id,
    user_id: filter.user_id,
  });
  return watch<Tables<'jobs'>>(client, 'jobs', f, onChange, onStatus);
}

/** uploaded -> processing (progress) -> ready / failed. Filter by material id, course id or user id. */
export function watchMaterials(
  client: StoodleyClient,
  filter: { material_id?: string; course_id?: string; user_id?: string },
  onChange: (payload: MaterialChange) => void,
  onStatus?: StatusCallback,
): Unsubscribe {
  const f = filterOf({ id: filter.material_id, course_id: filter.course_id, user_id: filter.user_id });
  return watch<Tables<'materials'>>(client, 'materials', f, onChange, onStatus);
}

/** queued -> generating -> ready / failed. Filter by study set id, course id or user id. */
export function watchStudySets(
  client: StoodleyClient,
  filter: { study_set_id?: string; course_id?: string; user_id?: string },
  onChange: (payload: StudySetChange) => void,
  onStatus?: StatusCallback,
): Unsubscribe {
  const f = filterOf({ id: filter.study_set_id, course_id: filter.course_id, user_id: filter.user_id });
  return watch<Tables<'study_sets'>>(client, 'study_sets', f, onChange, onStatus);
}

export type TutorMessageChange = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: TutorMessage | null;
  old: Partial<TutorMessage> | null;
};

/** Assistant reply: pending -> streaming (content grows) -> complete. */
export function watchTutorThread(
  client: StoodleyClient,
  threadId: string,
  onChange: (change: TutorMessageChange) => void,
  onStatus?: StatusCallback,
): Unsubscribe {
  return watch<Tables<'tutor_messages'>>(
    client,
    'tutor_messages',
    `thread_id=eq.${threadId}`,
    (p) =>
      onChange({
        eventType: p.eventType,
        new: p.eventType === 'DELETE' ? null : (p.new as unknown as TutorMessage),
        old: p.eventType === 'INSERT' ? null : (p.old as unknown as Partial<TutorMessage>),
      }),
    onStatus,
  );
}

export type TestAnswerChange = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: TestAnswer | null;
  old: Partial<TestAnswer> | null;
};

/** submitted -> graded (feedback appears) for every answer in a written-test attempt. */
export function watchTestAttempt(
  client: StoodleyClient,
  attemptId: string,
  onChange: (change: TestAnswerChange) => void,
  onStatus?: StatusCallback,
): Unsubscribe {
  return watch<Tables<'test_answers'>>(
    client,
    'test_answers',
    `attempt_id=eq.${attemptId}`,
    (p) =>
      onChange({
        eventType: p.eventType,
        new: p.eventType === 'DELETE' ? null : (p.new as unknown as TestAnswer),
        old: p.eventType === 'INSERT' ? null : (p.old as unknown as Partial<TestAnswer>),
      }),
    onStatus,
  );
}
