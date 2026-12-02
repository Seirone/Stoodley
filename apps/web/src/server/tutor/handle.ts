import type { Json, SendTutorMessageResult } from '@stoodley/core';
import { tutorMessageSchema, toStoodleyError } from '@stoodley/core';
import {
  assertNotRefused,
  bearerToken,
  buildParams,
  claimJob,
  consoleUsageSink,
  errorCodeOf,
  failJobById,
  getUserIdFromJwt,
  systemBlocks,
  textOf,
  usageRecord,
  cacheControl,
  type AdminClient,
  type ClaudeClient,
  type EmbeddingClient,
  type JobHandle,
  type UserClient,
} from '@stoodley/workers/lib';
import { TUTOR_HISTORY_MESSAGES, tutorSystemPrompt } from '@stoodley/workers/prompts';
import type { BetaContentBlockParam, BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages';
import { CitationCollector } from './citations';
import { retrieveChunks } from './retrieval';
import { encodeSse, SSE_HEADERS, type TutorSseEvents } from './sse';

export interface TutorDeps {
  userClientFor(jwt: string): UserClient;
  admin: AdminClient;
  claude: ClaudeClient;
  voyage: EmbeddingClient;
  now?(): number;
  /**
   * Keeps the reply generation alive after the response closes (route.ts passes `after(() => work)`).
   * The work never rejects. Without it (tests) the promise simply runs detached.
   */
  schedule?(work: Promise<void>): void;
  /** Claude stream timeout (default TUTOR_CLAUDE_TIMEOUT_MS). */
  claudeTimeoutMs?: number;
}

/**
 * Abort the Claude stream before the platform kills the function (route maxDuration = 300 s): the error then reaches
 * job.fail and the client instead of leaving the message 'streaming' until the 15-minute sweep.
 */
export const TUTOR_CLAUDE_TIMEOUT_MS = 270_000;

/** Minimum gap between DB flushes of the streaming text. */
export const FLUSH_INTERVAL_MS = 300;
/** tutor_messages.content check constraint. */
export const MAX_CONTENT_CHARS = 20_000;

type Emit = <K extends keyof TutorSseEvents>(event: K, data: TutorSseEvents[K]) => void;

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** POST /api/tutor. Steps 1-3 answer with plain JSON errors; from step 4 on the reply is an SSE stream. */
export async function handleTutorRequest(request: Request, deps: TutorDeps): Promise<Response> {
  const now = deps.now ?? (() => Date.now());

  // 1. auth
  const jwt = bearerToken(request.headers.get('authorization'));
  if (!jwt) return json(401, { error: 'unauthorized' });
  const userClient = deps.userClientFor(jwt);
  const userId = await getUserIdFromJwt(userClient, jwt);
  if (!userId) return json(401, { error: 'unauthorized' });

  // 2. body
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json(400, { error: 'invalid_body' });
  }
  const parsed = tutorMessageSchema.safeParse(raw);
  if (!parsed.success) return json(400, { error: 'invalid_body' });
  const input = parsed.data;

  // 3. quota + persistence
  const { data: rpcData, error: rpcError } = await userClient.rpc('send_tutor_message', {
    p_course_id: input.course_id,
    p_content: input.content,
    p_thread_id: input.thread_id,
  });
  if (rpcError) {
    const err = toStoodleyError(rpcError);
    switch (err.code) {
      case 'quota_exceeded':
        return json(402, { error: 'quota_exceeded', detail: err.quota ?? null, hint: err.hint ?? null });
      case 'course_not_found':
      case 'thread_not_found':
        return json(404, { error: err.code });
      case 'invalid_message':
        return json(400, { error: err.code });
      case 'too_many_jobs':
        return json(429, { error: err.code });
      default:
        return json(500, { error: 'internal_error' });
    }
  }
  const sent = (Array.isArray(rpcData) ? rpcData[0] : rpcData) as SendTutorMessageResult | null;
  if (!sent?.job_id || !sent.assistant_message_id) return json(500, { error: 'internal_error' });

  // The stream only forwards events. The reply itself is a detached promise (see deps.schedule) so a client
  // disconnect cannot freeze or drop it: it keeps generating and persisting.
  const ctl: { current: ReadableStreamDefaultController<Uint8Array> | null } = { current: null };
  let open = true;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      ctl.current = controller;
    },
    cancel() {
      open = false; // client went away: generation and persistence continue, events are dropped
    },
  });
  const emit: Emit = (event, data) => {
    if (!open || !ctl.current) return;
    try {
      ctl.current.enqueue(encodeSse(event, data));
    } catch {
      open = false;
    }
  };

  const work = (async () => {
    emit('meta', {
      thread_id: sent.thread_id,
      user_message_id: sent.user_message_id,
      assistant_message_id: sent.assistant_message_id,
      job_id: sent.job_id,
    });

    const jobRef: { current: JobHandle<'tutor_reply'> | null } = { current: null };
    try {
      await runReply({ deps, userClient, userId, input, sent, now, emit, jobRef });
    } catch (err) {
      console.error('tutor reply failed', err);
      try {
        if (jobRef.current) await jobRef.current.fail(err);
        else await failJobById(deps.admin, sent.job_id, err);
      } catch (failErr) {
        console.error('tutor job.fail failed', failErr);
      }
      emit('error', { code: errorCodeOf(err) });
    } finally {
      open = false;
      try {
        ctl.current?.close();
      } catch {
        /* already closed by cancel */
      }
    }
  })();
  deps.schedule?.(work);

  return new Response(stream, { status: 200, headers: SSE_HEADERS });
}

async function runReply(ctx: {
  deps: TutorDeps;
  userClient: UserClient;
  userId: string;
  input: { course_id: string; content: string };
  sent: SendTutorMessageResult;
  now: () => number;
  emit: Emit;
  jobRef: { current: JobHandle<'tutor_reply'> | null };
}): Promise<void> {
  const { deps, userClient, userId, input, sent, now, emit } = ctx;
  const { admin } = deps;

  // 4. claim
  const claim = await claimJob(admin, sent.job_id, 'tutor_reply', { runId: `web:${crypto.randomUUID()}` });
  if (claim.status !== 'claimed') {
    emit('error', { code: 'internal_error' });
    return;
  }
  const job = claim.job;
  ctx.jobRef.current = job;

  // 5. retrieval
  const chunks = await retrieveChunks({ voyage: deps.voyage, userClient, admin, courseId: input.course_id, query: input.content });

  // 6. history
  const history = await loadHistory(admin, sent.thread_id, sent.user_message_id, userId);

  // 7. course + level
  const { data: course } = await admin.from('courses').select('name').eq('id', input.course_id).eq('user_id', userId).maybeSingle();
  const { data: profile } = await admin.from('profiles').select('study_level').eq('id', userId).maybeSingle();

  // 8. Claude
  const documents: BetaContentBlockParam[] = chunks.map((c) => ({
    type: 'document',
    source: { type: 'text', media_type: 'text/plain', data: c.content },
    title: c.label,
    citations: { enabled: true },
  }));
  const params = buildParams({
    route: 'tutor',
    system: systemBlocks(
      tutorSystemPrompt({
        courseName: course?.name ?? 'this course',
        studyLevel: (profile?.study_level ?? null) as Parameters<typeof tutorSystemPrompt>[0]['studyLevel'],
      }),
    ),
    // One explicit cache breakpoint on the last history message. Retrieved documents live only in the newest user
    // turn (after the breakpoint), so the cached prefix (system + history) is byte-identical on the next turn.
    messages: [...withHistoryBreakpoint(history), { role: 'user', content: [...documents, { type: 'text', text: input.content }] }],
  });
  // No request.signal: the reply must be stored even if the client disconnects. The timeout ends a stalled stream
  // before the platform kills the function, so the failure reaches job.fail.
  const claudeStream = deps.claude.beta.messages.stream(params, { signal: AbortSignal.timeout(deps.claudeTimeoutMs ?? TUTOR_CLAUDE_TIMEOUT_MS) });

  // 9. stream out
  const collector = new CitationCollector(chunks);
  let text = '';
  let lastFlush = now();
  for await (const event of claudeStream) {
    if (event.type !== 'content_block_delta') continue;
    if (event.delta.type === 'text_delta') {
      text += event.delta.text;
      emit('delta', { text: event.delta.text });
      if (now() - lastFlush >= FLUSH_INTERVAL_MS) {
        lastFlush = now();
        await admin
          .from('tutor_messages')
          .update({ content: text.slice(0, MAX_CONTENT_CHARS), status: 'streaming' })
          .eq('id', sent.assistant_message_id)
          .eq('status', 'streaming');
      }
    } else if (event.delta.type === 'citations_delta') {
      const added = collector.add(event.delta.citation as { document_index?: number });
      if (added) emit('citation', added);
    }
  }

  // 10. finish
  const final = await claudeStream.finalMessage();
  const record = usageRecord('tutor', final, { chunks: chunks.length });
  consoleUsageSink(record);
  assertNotRefused(final, 'tutor'); // throws RefusalError -> job.fail + error event in the caller

  // Citations the final message carries but the live deltas did not.
  for (const block of final.content) {
    if (block.type !== 'text') continue;
    for (const c of block.citations ?? []) {
      const added = collector.add(c as { document_index?: number });
      if (added) emit('citation', added);
    }
  }

  const citations = collector.list();
  const { error } = await admin
    .from('tutor_messages')
    .update({ content: textOf(final).slice(0, MAX_CONTENT_CHARS), citations: citations as unknown as Json, status: 'complete', error: null })
    .eq('id', sent.assistant_message_id);
  if (error) throw new Error(`store tutor reply failed: ${error.message}`);
  await job.complete({ usage: record as never, citations: citations.length });
  emit('done', { message_id: sent.assistant_message_id });
}

/** Most recent complete messages read from the DB; the window below is cut from these. */
const HISTORY_FETCH_LIMIT = 200;
/** The history window slides in steps of this many messages, so the replayed prefix stays identical between turns. */
export const HISTORY_STEP = 6;

/**
 * Window over the thread's messages (oldest first). Up to TUTOR_HISTORY_MESSAGES are replayed as they are; beyond that
 * the oldest HISTORY_STEP messages are dropped at a time (not one per turn), so the start of the replayed history, and
 * with it the prompt-cache prefix, only moves every few turns.
 */
export function windowHistory<T>(messages: T[], max = TUTOR_HISTORY_MESSAGES, step = HISTORY_STEP): T[] {
  if (messages.length <= max) return messages;
  return messages.slice(Math.ceil((messages.length - max) / step) * step);
}

/** Put cache_control on the last block of the last history message (the previous assistant turn). */
function withHistoryBreakpoint(history: BetaMessageParam[]): BetaMessageParam[] {
  const last = history[history.length - 1];
  if (!last || typeof last.content !== 'string') return history;
  const block = { type: 'text' as const, text: last.content, cache_control: cacheControl('5m') };
  return [...history.slice(0, -1), { role: last.role, content: [block] }];
}

async function loadHistory(admin: AdminClient, threadId: string, userMessageId: string, userId: string): Promise<BetaMessageParam[]> {
  const { data, error } = await admin
    .from('tutor_messages')
    .select('role, content')
    .eq('thread_id', threadId)
    .eq('user_id', userId)
    .eq('status', 'complete')
    .neq('id', userMessageId)
    .order('created_at', { ascending: false })
    .limit(HISTORY_FETCH_LIMIT);
  if (error) throw new Error(`load history failed: ${error.message}`);
  const all = (data ?? []).filter((m) => m.content.trim().length > 0).reverse();
  const turns: BetaMessageParam[] = windowHistory(all).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
  while (turns.length > 0 && turns[0]!.role === 'assistant') turns.shift();
  return turns;
}
