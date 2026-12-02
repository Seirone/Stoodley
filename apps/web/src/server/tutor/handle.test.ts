import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { FakeClaude, FakeSupabase, FakeVoyage, charCitation, claudeText } from '@stoodley/workers/testing';
import { FLUSH_INTERVAL_MS, HISTORY_STEP, handleTutorRequest, windowHistory, type TutorDeps } from './handle';

vi.spyOn(console, 'info').mockImplementation(() => {});
vi.spyOn(console, 'error').mockImplementation(() => {});

const TOKEN = 'good.jwt.token';

interface Setup {
  db: FakeSupabase;
  claude: FakeClaude;
  voyage: FakeVoyage;
  userId: string;
  courseId: string;
  materialId: string;
  deps: TutorDeps;
  threadId: string;
}

function setup(opts: { matches?: { chunk_id: number; page: number | null; start_seconds: number | null; similarity: number; content?: string }[]; now?: () => number } = {}): Setup {
  const db = new FakeSupabase();
  const userId = randomUUID();
  const courseId = randomUUID();
  const materialId = randomUUID();
  const threadId = randomUUID();
  db.tokens.set(TOKEN, { sub: userId, role: 'authenticated' });
  db.seed('courses', { id: courseId, user_id: userId, name: 'Calculus 101' });
  db.seed('profiles', { id: userId, study_level: 'undergraduate' });
  db.seed('materials', { id: materialId, user_id: userId, kind: 'slides', title: 'Lecture 10 slides' });

  const matches = opts.matches ?? [
    { chunk_id: 11, page: 8, start_seconds: null, similarity: 0.8, content: 'The derivative measures change.' },
    { chunk_id: 12, page: 9, start_seconds: null, similarity: 0.6, content: 'The chain rule composes.' },
    { chunk_id: 13, page: 3, start_seconds: null, similarity: 0.1, content: 'Irrelevant.' },
  ];
  db.onRpc('match_chunks', () =>
    matches.map((m) => ({ material_id: materialId, material_title: 'Lecture 10 slides', content: m.content ?? 'text', ...m })),
  );
  db.onRpc('send_tutor_message', (args) => {
    const [userMsg] = db.seed('tutor_messages', { user_id: userId, thread_id: threadId, role: 'user', content: args.p_content, citations: [], status: 'complete' });
    const [asst] = db.seed('tutor_messages', { user_id: userId, thread_id: threadId, role: 'assistant', content: '', citations: [], status: 'pending' });
    const [job] = db.seed('jobs', {
      user_id: userId,
      kind: 'tutor_reply',
      status: 'queued',
      progress: 0,
      input: { thread_id: threadId, user_message_id: userMsg!.id, assistant_message_id: asst!.id },
      attempts: 0,
      trigger_run_id: null,
      started_at: null,
      finished_at: null,
      error: null,
      output: null,
    });
    return { thread_id: threadId, user_message_id: userMsg!.id, assistant_message_id: asst!.id, job_id: job!.id };
  });

  const claude = new FakeClaude();
  const voyage = new FakeVoyage();
  const deps: TutorDeps = { userClientFor: () => db.asClient(), admin: db.asClient(), claude: claude.asClient(), voyage: voyage.asClient(), now: opts.now };
  return { db, claude, voyage, userId, courseId, materialId, deps, threadId };
}

function post(s: Setup, body: unknown, headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }): Request {
  return new Request('http://localhost/api/tutor', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
}

async function events(res: Response): Promise<{ event: string; data: Record<string, unknown> }[]> {
  const text = await res.text();
  return text
    .split('\n\n')
    .filter(Boolean)
    .map((frame) => {
      const [e, d] = frame.split('\n');
      return { event: e!.slice('event: '.length), data: JSON.parse(d!.slice('data: '.length)) };
    });
}

const ask = (s: Setup, content = 'What is a derivative?') => post(s, { course_id: s.courseId, content });
const assistantRow = (s: Setup) => s.db.rows('tutor_messages').find((m) => m.role === 'assistant')!;
const jobRow = (s: Setup) => s.db.rows('jobs')[0]!;

describe('auth and request errors', () => {
  it('401 without bearer token', async () => {
    const s = setup();
    const noAuth = await handleTutorRequest(post(s, { course_id: s.courseId, content: 'hi' }, {}), s.deps);
    expect(noAuth.status).toBe(401);
  });

  it('401 with an invalid or expired token', async () => {
    const s = setup();
    const res = await handleTutorRequest(post(s, { course_id: s.courseId, content: 'hi' }, { authorization: 'Bearer bad.token.x' }), s.deps);
    expect(res.status).toBe(401);
    expect(s.claude.requests).toHaveLength(0);
  });

  it('400 on an invalid body', async () => {
    const s = setup();
    const res = await handleTutorRequest(post(s, { course_id: 'nope', content: '' }), s.deps);
    expect(res.status).toBe(400);
  });

  it('402 quota_exceeded carries the RPC detail and hint', async () => {
    const s = setup();
    s.db.onRpc('send_tutor_message', () => {
      throw { message: 'quota_exceeded', code: 'P0001', details: JSON.stringify({ metric: 'tutor_messages', limit: 20, used: 20 }), hint: 'upgrade' };
    });
    const res = await handleTutorRequest(ask(s), s.deps);
    expect(res.status).toBe(402);
    expect(await res.json()).toEqual({ error: 'quota_exceeded', detail: { metric: 'tutor_messages', limit: 20, used: 20 }, hint: 'upgrade' });
  });

  it.each([
    ['course_not_found', 404],
    ['thread_not_found', 404],
    ['invalid_message', 400],
    ['too_many_jobs', 429],
    ['something_else', 500],
  ])('maps rpc error %s to %i', async (message, status) => {
    const s = setup();
    s.db.onRpc('send_tutor_message', () => {
      throw { message, code: 'P0001' };
    });
    const res = await handleTutorRequest(ask(s), s.deps);
    expect(res.status).toBe(status);
    expect(s.claude.requests).toHaveLength(0);
  });
});

describe('happy path', () => {
  it('streams meta, deltas, citations, done and stores the final row', async () => {
    const s = setup();
    s.claude.reply(
      claudeText([
        { text: 'A derivative measures how fast something changes. ', citations: [charCitation(0, 'The derivative measures change.')] },
        { text: 'The chain rule handles compositions.', citations: [charCitation(1, 'The chain rule composes.'), charCitation(0, 'dup'), charCitation(7, 'unknown doc')] },
      ]),
    );
    const res = await handleTutorRequest(ask(s), s.deps);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const evs = await events(res);
    const names = evs.map((e) => e.event);
    expect(names[0]).toBe('meta');
    expect(names.at(-1)).toBe('done');
    expect(names.filter((n) => n === 'citation')).toHaveLength(2);
    expect(names).not.toContain('error');
    expect(names.indexOf('delta')).toBe(1);

    const full = 'A derivative measures how fast something changes. The chain rule handles compositions.';
    expect(evs.filter((e) => e.event === 'delta').map((e) => e.data.text).join('')).toBe(full);

    const row = assistantRow(s);
    expect(row.status).toBe('complete');
    expect(row.content).toBe(full);
    expect(row.citations).toEqual([
      { chunk_id: 11, material_id: s.materialId, label: 'Lecture 10 slides, slide 8', page: 8 },
      { chunk_id: 12, material_id: s.materialId, label: 'Lecture 10 slides, slide 9', page: 9 },
    ]);
    expect(evs[0]!.data).toMatchObject({ thread_id: s.threadId, assistant_message_id: row.id, job_id: jobRow(s).id });
    expect(evs.at(-1)!.data).toEqual({ message_id: row.id });

    const job = jobRow(s);
    expect(job.status).toBe('succeeded');
    expect(job.output).toMatchObject({ citations: 2, usage: { route: 'tutor' } });
    expect(String(job.trigger_run_id)).toMatch(/^web:/);
  });

  it('truncates very long answers to 20000 chars', async () => {
    const s = setup();
    s.claude.reply(claudeText(['x'.repeat(25_000)]));
    await events(await handleTutorRequest(ask(s), s.deps));
    expect(String(assistantRow(s).content)).toHaveLength(20_000);
    expect(assistantRow(s).status).toBe('complete');
  });
});

describe('request shape', () => {
  it('sends documents with citations, adaptive thinking, low effort, no output format and no top-level auto cache_control', async () => {
    const s = setup();
    s.claude.reply(claudeText(['ok']));
    await events(await handleTutorRequest(ask(s, 'Explain the chain rule'), s.deps));
    const req = s.claude.requests[0]!;
    expect(req.model).toBe('claude-opus-5-5');
    expect(req.thinking).toEqual({ type: 'adaptive' });
    expect(req.output_config).toEqual({ effort: 'low' });
    expect(req.cache_control).toBeUndefined(); // auto-caching wrote the newest turn on every request and was never read (F4)
    const last = req.messages.at(-1)!;
    expect(last.role).toBe('user');
    const blocks = last.content as { type: string; [k: string]: unknown }[];
    // chunk 13 (similarity 0.1) was dropped
    expect(blocks.map((b) => b.type)).toEqual(['document', 'document', 'text']);
    expect(blocks[0]).toEqual({
      type: 'document',
      source: { type: 'text', media_type: 'text/plain', data: 'The derivative measures change.' },
      title: 'Lecture 10 slides, slide 8',
      citations: { enabled: true },
    });
    expect(blocks[2]).toEqual({ type: 'text', text: 'Explain the chain rule' });
    expect(JSON.stringify(req.system)).toContain('Calculus 101');
    expect(s.voyage.calls[0]!.input).toEqual(['Explain the chain rule']);
  });

  it('sends only the text block when retrieval finds nothing', async () => {
    const s = setup({ matches: [{ chunk_id: 1, page: 1, start_seconds: null, similarity: 0.05 }] });
    s.claude.reply(claudeText(['I do not see that in your materials.']));
    const evs = await events(await handleTutorRequest(ask(s), s.deps));
    expect(s.claude.requests[0]!.messages.at(-1)!.content).toEqual([{ type: 'text', text: 'What is a derivative?' }]);
    expect(evs.at(-1)!.event).toBe('done');
    expect(assistantRow(s).citations).toEqual([]);
  });
});

const textOf = (m: { content?: unknown }) => (typeof m.content === 'string' ? m.content : (m.content as { text: string }[])[0]!.text);

function seedHistory(s: Setup, count: number) {
  for (let i = 0; i < count; i++) {
    s.db.seed('tutor_messages', { user_id: s.userId, thread_id: s.threadId, role: i % 2 === 0 ? 'user' : 'assistant', content: `m${i}`, citations: [], status: 'complete' });
  }
}

describe('history', () => {
  it('replays complete messages in order, starting with a user turn, excluding the new message', async () => {
    const s = setup();
    // 15 prior complete messages (u0 a1 u2 ...) plus a failed one that must be ignored.
    seedHistory(s, 15);
    s.db.seed('tutor_messages', { user_id: s.userId, thread_id: s.threadId, role: 'assistant', content: 'broken', citations: [], status: 'failed' });
    // another thread
    s.db.seed('tutor_messages', { user_id: s.userId, thread_id: randomUUID(), role: 'user', content: 'other thread', citations: [], status: 'complete' });
    s.claude.reply(claudeText(['ok']));
    await events(await handleTutorRequest(ask(s, 'now'), s.deps));

    const msgs = s.claude.requests[0]!.messages;
    const history = msgs.slice(0, -1);
    // 15 > 12: the oldest 6 are dropped in one step (m0..m5), leaving m6..m14.
    expect(history.map(textOf)).toEqual(Array.from({ length: 9 }, (_, i) => `m${i + 6}`));
    expect(history[0]!.role).toBe('user');
    expect(JSON.stringify(msgs)).not.toContain('broken');
    expect(JSON.stringify(msgs)).not.toContain('other thread');
    expect(msgs.at(-1)!.role).toBe('user');
  });

  it('puts one explicit cache breakpoint on the last history message and keeps documents only in the newest turn (F4)', async () => {
    const s = setup();
    seedHistory(s, 4);
    s.claude.reply(claudeText(['ok']));
    await events(await handleTutorRequest(ask(s, 'next question'), s.deps));
    const msgs = s.claude.requests[0]!.messages;
    const history = msgs.slice(0, -1);
    expect(history).toHaveLength(4);
    const flagged = JSON.stringify(msgs).match(/cache_control/g) ?? [];
    expect(flagged).toHaveLength(1);
    expect(history.at(-1)!.content).toEqual([{ type: 'text', text: 'm3', cache_control: { type: 'ephemeral' } }]);
    expect(JSON.stringify(history)).not.toContain('"document"');
    expect((msgs.at(-1)!.content as { type: string }[]).some((b) => b.type === 'document')).toBe(true);
  });

  it('keeps the replayed prefix identical across turns by sliding the window in steps (F4)', () => {
    const all = Array.from({ length: 40 }, (_, i) => i);
    const start = (n: number) => windowHistory(all.slice(0, n))[0];
    expect(start(12)).toBe(0);
    // from 13 to 18 messages the window start is the same, then it moves by exactly one step
    for (let n = 13; n <= 18; n++) expect(start(n)).toBe(HISTORY_STEP);
    expect(start(19)).toBe(2 * HISTORY_STEP);
    expect(windowHistory(all.slice(0, 18)).length).toBeLessThanOrEqual(12);
  });
});

describe('timeout and detached generation (F10)', () => {
  it('passes an abort signal to the Claude stream', async () => {
    const s = setup();
    s.claude.reply(claudeText(['ok']));
    await events(await handleTutorRequest(ask(s), s.deps));
    expect(s.claude.streamOptions[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('a stalled stream times out, fails the job and the message and emits an error event', async () => {
    const s = setup();
    s.claude.reply(() => new Promise(() => undefined)); // never answers
    s.deps.claudeTimeoutMs = 20;
    const evs = await events(await handleTutorRequest(ask(s), s.deps));
    expect(evs.at(-1)).toMatchObject({ event: 'error' });
    expect(assistantRow(s).status).toBe('failed');
    expect(jobRow(s).status).toBe('failed');
  });

  it('hands the generation to deps.schedule and stores the reply even when the client never reads the stream', async () => {
    const s = setup();
    s.claude.reply(claudeText(['Stored anyway.']));
    let scheduled: Promise<void> | undefined;
    s.deps.schedule = (work) => {
      scheduled = work;
    };
    const res = await handleTutorRequest(ask(s), s.deps);
    await res.body!.cancel(); // client disconnects immediately
    await scheduled;
    expect(scheduled).toBeDefined();
    expect(assistantRow(s)).toMatchObject({ status: 'complete', content: 'Stored anyway.' });
    expect(jobRow(s).status).toBe('succeeded');
  });
});

describe('flush throttling', () => {
  const longText = 'a'.repeat(24 * 6); // six ~24-char deltas
  const streamingFlushes = (s: Setup) => s.db.writes.filter((w) => w.table === 'tutor_messages' && w.rows[0]!.status === 'streaming' && w.rows[0]!.content !== '');

  it('does not flush when less than the interval has elapsed', async () => {
    const s = setup({ now: () => 1_000 });
    s.claude.reply(claudeText([longText]));
    await events(await handleTutorRequest(ask(s), s.deps));
    expect(streamingFlushes(s)).toHaveLength(0);
    expect(assistantRow(s).content).toBe(longText);
  });

  it('flushes at most once per interval', async () => {
    let t = 0;
    const s = setup({ now: () => (t += FLUSH_INTERVAL_MS) });
    s.claude.reply(claudeText([longText]));
    await events(await handleTutorRequest(ask(s), s.deps));
    const flushes = streamingFlushes(s);
    expect(flushes.length).toBeGreaterThan(0);
    expect(flushes.length).toBeLessThanOrEqual(6);
    // flushed content is a growing prefix of the answer
    for (const f of flushes) expect(longText.startsWith(String(f.rows[0]!.content))).toBe(true);
  });
});
