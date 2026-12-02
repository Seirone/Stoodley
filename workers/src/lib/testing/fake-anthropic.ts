import type { BetaMessage, BetaRawMessageStreamEvent, BetaTextCitation } from '@anthropic-ai/sdk/resources/beta/messages';
import type { MessageCreateParamsBase } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { ClaudeClient } from '../claude';

/**
 * Scripted Claude. Queue responses (messages or functions of the request); every request is recorded.
 * Supports `beta.messages.stream()` (events iterable, `.on('text')`, `.finalMessage()`) and
 * `beta.messages.create()`, which is all the shared wrapper and the tutor route use.
 *
 *   const claude = new FakeClaude().reply(claudeJson({ result: { kind: 'notes', ... } }));
 *   await callStructured({...}, { client: claude.asClient() });
 *   expect(claude.requests[0].output_config).toEqual(...)
 */
export type FakeReply = BetaMessage | ((params: MessageCreateParamsBase) => BetaMessage | Promise<BetaMessage>) | Error;

export class FakeClaude {
  readonly requests: MessageCreateParamsBase[] = [];
  /** Options passed to each beta.messages.stream() call (e.g. the abort signal). */
  readonly streamOptions: ({ signal?: AbortSignal } | undefined)[] = [];
  private readonly queue: FakeReply[] = [];
  private fallback?: FakeReply;

  /** Queue one reply (used in order). */
  reply(...replies: FakeReply[]): this {
    this.queue.push(...replies);
    return this;
  }

  /** Reply used when the queue is empty (otherwise an empty queue throws). */
  replyAlways(reply: FakeReply): this {
    this.fallback = reply;
    return this;
  }

  asClient(): ClaudeClient {
    return this as unknown as ClaudeClient;
  }

  private async next(params: MessageCreateParamsBase): Promise<BetaMessage> {
    this.requests.push(structuredClone(params));
    const reply = this.queue.shift() ?? this.fallback;
    if (!reply) throw new Error(`FakeClaude: no reply queued for request #${this.requests.length}`);
    if (reply instanceof Error) throw reply;
    return typeof reply === 'function' ? await reply(params) : reply;
  }

  readonly beta = {
    messages: {
      create: async (params: MessageCreateParamsBase) => this.next(params),
      stream: (params: MessageCreateParamsBase, opts?: { signal?: AbortSignal }) => {
        this.streamOptions.push(opts);
        return new FakeStream(this.next(params), opts?.signal);
      },
    },
  };

  /** Files API (GA `client.files`): uploads are recorded; ids are file_fake_N. */
  readonly uploadedFiles: { id: string; deleted: boolean }[] = [];
  readonly files = {
    upload: async (_params: unknown) => {
      const file = { id: `file_fake_${this.uploadedFiles.length + 1}`, deleted: false };
      this.uploadedFiles.push(file);
      return { id: file.id, type: 'file', filename: 'upload', mime_type: 'application/pdf', size_bytes: 0, created_at: new Date().toISOString(), downloadable: false };
    },
    delete: async (fileId: string) => {
      const file = this.uploadedFiles.find((f) => f.id === fileId);
      if (file) file.deleted = true;
      return { id: fileId, type: 'file_deleted' };
    },
  };
}

type TextListener = (delta: string, snapshot: string) => void;

class FakeStream implements AsyncIterable<BetaRawMessageStreamEvent> {
  private readonly textListeners: TextListener[] = [];
  private consumed = false;

  constructor(
    private readonly message: Promise<BetaMessage>,
    private readonly signal?: AbortSignal,
  ) {
    this.message.catch(() => undefined);
  }

  on(event: string, listener: TextListener): this {
    if (event === 'text') this.textListeners.push(listener);
    return this;
  }

  async finalMessage(): Promise<BetaMessage> {
    if (!this.consumed) for await (const _ of this) void _;
    return this.message;
  }

  abort(): void {}

  async *[Symbol.asyncIterator](): AsyncIterator<BetaRawMessageStreamEvent> {
    this.consumed = true;
    const msg = await this.untilAborted(this.message);
    for (const event of streamEventsFor(msg)) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        const delta = event.delta.text;
        this.snapshot += delta;
        for (const l of this.textListeners) l(delta, this.snapshot);
      }
      yield event;
    }
  }
  private snapshot = '';

  /** Reject like the SDK does when the request signal fires before the stream finishes. */
  private untilAborted<T>(promise: Promise<T>): Promise<T> {
    const signal = this.signal;
    if (!signal) return promise;
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => reject(new Error('Request was aborted.'));
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
      promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    });
  }
}

/** The raw SSE events a real stream would emit for a message (text in ~24-char deltas, citations as deltas). */
export function streamEventsFor(msg: BetaMessage): BetaRawMessageStreamEvent[] {
  const events: unknown[] = [{ type: 'message_start', message: { ...msg, content: [], stop_reason: null } }];
  msg.content.forEach((block, index) => {
    if (block.type === 'text') {
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '', citations: null } });
      for (let i = 0; i < block.text.length; i += 24) {
        events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text.slice(i, i + 24) } });
      }
      for (const citation of block.citations ?? []) {
        events.push({ type: 'content_block_delta', index, delta: { type: 'citations_delta', citation } });
      }
    } else {
      events.push({ type: 'content_block_start', index, content_block: block });
    }
    events.push({ type: 'content_block_stop', index });
  });
  events.push({ type: 'message_delta', delta: { stop_reason: msg.stop_reason, stop_sequence: null, stop_details: msg.stop_details }, usage: msg.usage });
  events.push({ type: 'message_stop' });
  return events as BetaRawMessageStreamEvent[];
}

/* ------------------------------------------------------------------ message builders */

let counter = 0;

interface MessageOptions {
  stopReason?: BetaMessage['stop_reason'];
  model?: string;
  usage?: Partial<BetaMessage['usage']>;
  refusalCategory?: 'cyber' | 'bio' | 'frontier_llm' | 'reasoning_extraction' | 'general_harms' | null;
  /** Mark the message as served by a server-side fallback model. */
  fallback?: boolean;
}

export function fakeMessage(content: BetaMessage['content'], opts: MessageOptions = {}): BetaMessage {
  const usage = {
    input_tokens: 1200,
    output_tokens: 800,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 0 },
    iterations: opts.fallback ? [{ type: 'fallback_message' }] : null,
    ...opts.usage,
  };
  return {
    id: `msg_fake_${++counter}`,
    type: 'message',
    role: 'assistant',
    model: opts.model ?? 'claude-opus-5-5',
    content,
    stop_reason: opts.stopReason ?? 'end_turn',
    stop_sequence: null,
    stop_details: opts.stopReason === 'refusal' ? { type: 'refusal', category: opts.refusalCategory ?? null, explanation: null } : null,
    usage,
  } as unknown as BetaMessage;
}

/** Structured-output reply: the JSON text Claude would return for output_config.format. */
export function claudeJson(value: unknown, opts: MessageOptions = {}): BetaMessage {
  return fakeMessage([{ type: 'thinking', thinking: '', signature: 'sig' } as never, { type: 'text', text: JSON.stringify(value), citations: null } as never], opts);
}

/** Plain text reply, optionally with citations (tutor). */
export function claudeText(parts: (string | { text: string; citations: BetaTextCitation[] })[], opts: MessageOptions = {}): BetaMessage {
  return fakeMessage(
    parts.map((p) => (typeof p === 'string' ? { type: 'text', text: p, citations: null } : { type: 'text', text: p.text, citations: p.citations })) as never,
    opts,
  );
}

/** Claude (and its fallback chain) declined. */
export function claudeRefusal(category: MessageOptions['refusalCategory'] = 'cyber'): BetaMessage {
  return fakeMessage([], { stopReason: 'refusal', refusalCategory: category });
}

/** Output cut off at max_tokens (partial JSON). */
export function claudeTruncated(partial = '{"result":{"kind":"notes","summary":"'): BetaMessage {
  return fakeMessage([{ type: 'text', text: partial, citations: null } as never], { stopReason: 'max_tokens' });
}

/** A char_location citation pointing at document `documentIndex` (plain-text documents). */
export function charCitation(documentIndex: number, citedText: string, documentTitle: string | null = null): BetaTextCitation {
  return {
    type: 'char_location',
    cited_text: citedText,
    document_index: documentIndex,
    document_title: documentTitle,
    start_char_index: 0,
    end_char_index: citedText.length,
    file_id: null,
  } as BetaTextCitation;
}
