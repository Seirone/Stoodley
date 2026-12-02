/** Server-sent-events encoder for the tutor stream. */

export interface MetaEvent {
  thread_id: string;
  user_message_id: string;
  assistant_message_id: string;
  job_id: string;
}

export interface CitationEvent {
  chunk_id: number;
  material_id: string;
  label: string;
  page?: number;
  start_seconds?: number;
}

export interface TutorSseEvents {
  meta: MetaEvent;
  delta: { text: string };
  citation: CitationEvent;
  done: { message_id: string };
  error: { code: string };
}

const encoder = new TextEncoder();

/** One SSE frame: `event: <name>\ndata: <json>\n\n` (JSON has no raw newlines, so one data line is enough). */
export function encodeSse<K extends keyof TutorSseEvents>(event: K, data: TutorSseEvents[K]): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-store, no-transform',
  connection: 'keep-alive',
  'x-accel-buffering': 'no',
} as const;
