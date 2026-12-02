'use client';

import type { LessonPart, TutorCitation, TutorMessage } from '@stoodley/core';
import { ArrowRight, Check, ChevronLeft, ChevronRight, FileText, Lightbulb, Mic, Plus, Send, SquarePen } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Button, ButtonLink, Card, Chip, EmptyState, ErrorState, IconButton, LoadingState, Mascot, cx } from '@/components';
import { accent } from '@/lib/styles';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/supabase';

import { completePart, loadTutorContext, loadTutorThread, streamTutorReply } from './api';
import { demoTutorContext, demoTutorThread } from './demo';
import { Rich } from './rich';
import type { TutorContext, TutorThreadData } from './types';


export function TutorScreen() {
  const params = useSearchParams();
  const courseParam = params.get('course');
  const lessonParam = params.get('lesson');
  const ctx = useQuery(['tutor-context', courseParam, lessonParam], (c) => loadTutorContext(c, courseParam, lessonParam), {
    demo: demoTutorContext as TutorContext | null,
  });

  if (ctx.loading) return <LoadingState label="Loading your tutor" />;
  if (ctx.error) return <ErrorState message={ctx.error} onRetry={ctx.reload} />;
  if (!ctx.data) {
    return <EmptyState title="Add a course to meet your tutor" body="The tutor answers from the materials in your courses." action={<ButtonLink href="/courses">Go to courses</ButtonLink>} />;
  }
  return <TutorWorkspace key={ctx.data.course.id} ctx={ctx.data} />;
}

function TutorWorkspace({ ctx }: { ctx: TutorContext }) {
  const thread = useQuery(['tutor-thread', ctx.course.id], (c) => loadTutorThread(c, ctx.course.id), { demo: demoTutorThread as TutorThreadData });
  return (
    <div className="flex flex-wrap items-stretch gap-5">
      {ctx.lesson && <LessonColumn ctx={ctx} lesson={ctx.lesson} />}
      <ChatColumn ctx={ctx} initial={thread.data} loading={thread.loading} error={thread.error} onRetry={thread.reload} />
    </div>
  );
}

/* ---------------- lesson ---------------- */

function minutesLeft(parts: LessonPart[], done: Set<string>): number {
  return parts.filter((p) => !done.has(p.id)).reduce((n, p) => n + (p.est_minutes ?? 0), 0);
}

function LessonColumn({ ctx, lesson }: { ctx: TutorContext; lesson: NonNullable<TutorContext['lesson']> }) {
  const { parts } = lesson;
  const [done, setDone] = useState(() => new Set(parts.filter((p) => p.completed_at).map((p) => p.id)));
  const [index, setIndex] = useState(() => Math.max(0, parts.findIndex((p) => !p.completed_at)));
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const part = parts[index];

  const percent = done.size === (parts.filter((p) => p.completed_at).length) ? lesson.percent : Math.round((100 * done.size) / parts.length);
  const left = minutesLeft(parts, done);

  if (!part) return null;
  const isLast = index === parts.length - 1;

  const next = async () => {
    setSaveError(null);
    if (!done.has(part.id)) {
      try {
        await completePart(part.id);
        setDone((d) => new Set(d).add(part.id));
      } catch (e) {
        setSaveError(friendlyError(e));
        return;
      }
    }
    if (!isLast) setIndex(index + 1);
  };

  return (
    <section aria-label="Lesson" className="flex min-w-0 flex-[999_1_480px] flex-col gap-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-bold text-body">
            <span aria-hidden className={cx('size-2.5 rounded-[4px]', accent(ctx.course.color).solid)} />
            {ctx.course.name} · Lesson from {ctx.materialCount} {ctx.materialCount === 1 ? 'source' : 'sources'}
          </p>
          <h1 className="mt-1 text-[30px] leading-[1.15] font-extrabold tracking-[-0.025em] text-heading">{lesson.set.title}</h1>
        </div>
        <p className="text-sm font-extrabold">
          {percent}%{left > 0 && ` · ~${left} min left`}
        </p>
      </div>

      <ol className="flex flex-wrap gap-2" aria-label="Lesson parts">
        {parts.map((p, i) => {
          const isDone = done.has(p.id);
          const current = i === index;
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-current={current ? 'step' : undefined}
                onClick={() => setIndex(i)}
                className={cx(
                  'flex h-10 cursor-pointer items-center gap-2 rounded-full border-[1.5px] pr-3.5 pl-1.5 text-sm font-bold transition-colors',
                  current ? 'border-ink-violet bg-surface-soft text-heading' : 'border-card-border bg-white text-body hover:bg-surface-soft',
                )}>
                <span className={cx('flex size-7 items-center justify-center rounded-full text-[12px] font-extrabold', isDone ? 'bg-success text-white' : current ? 'bg-ink-violet text-white' : 'bg-tile text-ink-violet')}>
                  {isDone ? <Check size={13} strokeWidth={3} aria-hidden /> : i + 1}
                </span>
                {p.title}
              </button>
            </li>
          );
        })}
      </ol>

      <Card className="flex flex-col gap-4 p-7">
        <p className="text-lbl font-extrabold tracking-[0.05em] text-pink-deep">
          PART {index + 1} OF {parts.length}
        </p>
        <h2 className="text-[26px] leading-[1.2] font-extrabold text-heading">{part.title}</h2>
        <PartBlocks part={part} />
        {part.content.exam_tip && (
          <div className="flex items-start gap-3 rounded-[18px] bg-tip-bg px-4 py-3.5">
            <Lightbulb size={20} aria-hidden className="mt-0.5 flex-none text-tip-icon" />
            <p className="text-[14px] leading-[1.55] text-tip-text">
              <Rich text={part.content.exam_tip} />
            </p>
          </div>
        )}
        {part.content.quick_check && <QuickCheck key={part.id} check={part.content.quick_check} value={picked[part.id]} onPick={(v) => setPicked((s) => ({ ...s, [part.id]: v }))} />}
      </Card>

      {saveError && (
        <p role="alert" className="text-sm font-bold text-danger">
          {saveError}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {index > 0 ? (
          <Button variant="secondary" icon={<ChevronLeft size={20} aria-hidden />} onClick={() => setIndex(index - 1)}>
            Part {index}
          </Button>
        ) : (
          <span />
        )}
        <Button icon={isLast ? <Check size={20} aria-hidden /> : undefined} onClick={next}>
          {isLast ? 'Finish lesson' : `Continue to part ${index + 2}`}
          {!isLast && <ChevronRight size={20} aria-hidden />}
        </Button>
      </div>
    </section>
  );
}

function PartBlocks({ part }: { part: LessonPart }) {
  return (
    <>
      {part.content.blocks.map((b, i) => {
        if (b.type === 'diagram' && Array.isArray(b.boxes)) {
          const boxes = b.boxes as unknown as { title: string; sub?: string }[];
          return (
            <div key={i} className="flex flex-wrap items-center gap-2">
              {boxes.map((box, j) => {
                const last = j === boxes.length - 1;
                return (
                  <div key={j} className="contents">
                    <div className={cx('flex min-w-[120px] flex-[1_1_120px] flex-col items-center gap-0.5 rounded-[18px] border-2 border-ink-violet px-2.5 py-3.5 text-center text-[14px] font-extrabold', last ? 'bg-ink-violet text-white' : 'bg-white text-heading')}>
                      {box.title}
                      {box.sub && <span className={cx('text-sm font-semibold', last ? 'text-on-dark-soft' : 'text-body')}>{box.sub}</span>}
                    </div>
                    {!last && <ArrowRight size={20} aria-hidden className="flex-none text-purple" />}
                  </div>
                );
              })}
            </div>
          );
        }
        const text = typeof b.text === 'string' ? b.text : null;
        if (!text) return null;
        return (
          <p key={i} className="m-0 text-base leading-[1.7] text-reading-soft">
            <Rich text={text} />
          </p>
        );
      })}
    </>
  );
}

function QuickCheck({ check, value, onPick }: { check: NonNullable<LessonPart['content']['quick_check']>; value: number | undefined; onPick: (i: number) => void }) {
  const answered = value !== undefined;
  return (
    <div className="flex flex-col gap-2.5 border-t border-divider pt-4">
      <p className="text-[15px] font-bold">Quick check: {check.question}</p>
      <div className="flex flex-wrap gap-2.5" role="group" aria-label="Answers">
        {check.options.map((o, i) => {
          const right = answered && i === check.answer_index;
          const wrong = answered && value === i && i !== check.answer_index;
          return (
            <Chip
              key={o}
              selected={value === i && !wrong}
              onClick={() => onPick(i)}
              className={cx('h-10', right && 'border-success bg-success text-white hover:bg-success', wrong && 'border-danger bg-danger-soft text-danger hover:bg-danger-soft')}>
              {right && <Check size={14} aria-hidden />}
              {o}
            </Chip>
          );
        })}
      </div>
      {answered && (
        <p role="status" className={cx('text-sm font-bold', value === check.answer_index ? 'text-success' : 'text-danger')}>
          {value === check.answer_index ? 'Correct.' : `Not quite. The answer is ${check.options[check.answer_index]}.`}
        </p>
      )}
    </div>
  );
}

/* ---------------- chat ---------------- */

interface Bubble {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: TutorCitation[];
  failed?: boolean;
  pending?: boolean;
}

const SUGGESTIONS = ['Quiz me on this', 'Explain simpler', 'Make flashcards'];

const ERROR_COPY: Record<string, string> = {
  quota_exceeded: "You've used today's free tutor messages. Upgrade for more.",
  too_many_jobs: 'The tutor is busy. Try again in a moment.',
  not_authenticated: 'Sign in again to keep chatting.',
};

function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code;
  return (code && ERROR_COPY[code]) || friendlyError(e);
}

function toBubble(m: TutorMessage): Bubble {
  return { id: m.id, role: m.role === 'user' ? 'user' : 'assistant', content: m.content, citations: m.citations ?? [], failed: m.status === 'failed' };
}

function ChatColumn({ ctx, initial, loading, error, onRetry }: { ctx: TutorContext; initial: TutorThreadData | undefined; loading: boolean; error: string | null; onRetry: () => void }) {
  const [bubbles, setBubbles] = useState<Bubble[] | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [stepByStep, setStepByStep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const recogRef = useRef<{ stop(): void } | null>(null);

  const shown = bubbles ?? (initial ? initial.messages.map(toBubble) : []);
  const activeThread = threadId ?? initial?.threadId ?? null;
  const lastContent = shown[shown.length - 1]?.content;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown.length, lastContent]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const speech = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as { SpeechRecognition?: new () => SpeechLike; webkitSpeechRecognition?: new () => SpeechLike };
    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
  }, []);

  const send = async (raw: string) => {
    const content = raw.trim();
    if (!content || busy) return;
    const prompt = stepByStep ? `Explain step by step. ${content}` : content;
    const base = bubbles ?? shown;
    const n = ++seq.current;
    const uid = `u-${n}`;
    const aid = `a-${n}`;
    setBubbles([...base, { id: uid, role: 'user', content, citations: [] }, { id: aid, role: 'assistant', content: '', citations: [], pending: true }]);
    setText('');
    setBusy(true);
    setSendError(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const patch = (fn: (b: Bubble) => Bubble) => setBubbles((cur) => (cur ?? []).map((b) => (b.id === aid ? fn(b) : b)));
    try {
      await streamTutorReply(
        { courseId: ctx.course.id, threadId: activeThread || undefined, content: prompt },
        {
          onMeta: (m) => setThreadId(m.thread_id),
          onDelta: (t) => patch((b) => ({ ...b, content: b.content + t })),
          onCitation: (c) => patch((b) => ({ ...b, citations: [...b.citations, c] })),
        },
        ctrl.signal,
      );
      patch((b) => ({ ...b, pending: false }));
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setSendError(errorText(e));
      setBubbles((cur) => (cur ?? []).filter((b) => b.id !== aid || b.content.length > 0).map((b) => (b.id === aid ? { ...b, pending: false, failed: true } : b)));
    } finally {
      setBusy(false);
    }
  };

  const newChat = () => {
    abortRef.current?.abort();
    setBubbles([]);
    setThreadId('');
    setBusy(false);
    setSendError(null);
    setText('');
  };

  const toggleVoice = () => {
    if (listening) {
      recogRef.current?.stop();
      return;
    }
    if (!speech) return;
    const r = new speech();
    r.lang = 'en-US';
    r.interimResults = false;
    r.onresult = (ev) => {
      const t = Array.from(ev.results).map((x) => x[0]?.transcript ?? '').join(' ');
      setText((cur) => `${cur} ${t}`.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recogRef.current = r;
    setListening(true);
    r.start();
  };

  const lastIsPending = shown[shown.length - 1]?.pending && shown[shown.length - 1]?.content === '';

  return (
    <section aria-label="Tutor chat" className="flex h-[max(560px,calc(100vh-76px))] min-w-0 flex-[1_1_360px] flex-col self-start overflow-hidden rounded-[28px] border border-card-border bg-white shadow-card min-[900px]:sticky min-[900px]:top-7">
      <div className="flex items-center justify-between gap-3 border-b border-divider px-[18px] py-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Mascot size={40} className="flex-none" />
          <div className="min-w-0">
            <p className="text-[15px] font-bold">Stoodley Tutor</p>
            <p className="truncate text-sm text-body">Knows your {ctx.course.name} materials</p>
          </div>
        </div>
        <IconButton label="New chat" onClick={newChat} className="size-10 flex-none">
          <SquarePen size={18} aria-hidden />
        </IconButton>
      </div>

      <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-[18px]" aria-live="polite">
        {loading && !bubbles ? (
          <p role="status" className="text-sm text-body">Loading your conversation…</p>
        ) : error && !bubbles ? (
          <div role="alert" className="flex flex-col items-start gap-2 text-sm">
            <p className="text-danger">{error}</p>
            <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>
          </div>
        ) : shown.length === 0 ? (
          <div className="m-auto flex max-w-[260px] flex-col items-center gap-2 text-center">
            <Mascot size={72} />
            <p className="text-[15px] font-bold">Ask your first question</p>
            <p className="text-sm text-body">I answer from your {ctx.course.name} materials and cite where it came from.</p>
          </div>
        ) : (
          shown.map((b) => <MessageBubble key={b.id} b={b} />)
        )}
        {lastIsPending && <p className="sr-only" role="status">The tutor is thinking</p>}
      </div>

      {sendError && (
        <p role="alert" className="px-[18px] pb-2 text-sm font-bold text-danger">
          {sendError}
        </p>
      )}

      <div className="flex flex-wrap gap-2 px-[18px] pb-2.5">
        {SUGGESTIONS.map((s) => (
          <Chip key={s} onClick={() => void send(s)} disabled={busy} className="disabled:opacity-60">
            {s}
          </Chip>
        ))}
      </div>

      <form
        className="mx-3.5 mb-3.5 flex flex-col gap-2.5 rounded-[22px] border-[1.5px] border-border py-3 pr-3 pb-2.5 pl-4 focus-within:border-purple"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}>
        <label htmlFor="tutor-q" className="sr-only">
          Ask the tutor
        </label>
        <input
          id="tutor-q"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={4000}
          autoComplete="off"
          placeholder={`Ask anything about ${ctx.course.name}…`}
          className="w-full min-w-0 bg-transparent text-[15px] font-medium text-text placeholder:text-placeholder focus:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <IconButton label="Attach file" disabled title="File attachments are not available yet" className="size-[34px] disabled:cursor-not-allowed disabled:opacity-50">
              <Plus size={16} aria-hidden />
            </IconButton>
            <Chip selected={stepByStep} onClick={() => setStepByStep((v) => !v)}>
              Step by step
            </Chip>
          </div>
          <div className="flex items-center gap-1.5">
            <IconButton
              label={listening ? 'Stop voice input' : 'Voice input'}
              onClick={toggleVoice}
              disabled={!speech}
              title={speech ? undefined : 'Voice input is not supported in this browser'}
              className={cx('size-[34px] border-0 disabled:cursor-not-allowed disabled:opacity-50', listening && 'bg-danger-soft text-danger')}>
              <Mic size={17} aria-hidden />
            </IconButton>
            <button
              type="submit"
              aria-label="Send"
              disabled={busy || !text.trim()}
              className="flex size-[38px] cursor-pointer items-center justify-center rounded-full bg-ink-violet text-white transition-colors hover:bg-heading disabled:cursor-not-allowed disabled:opacity-60">
              <Send size={17} aria-hidden />
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

interface SpeechLike {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

function MessageBubble({ b }: { b: Bubble }) {
  if (b.role === 'user') {
    return <div className="max-w-[85%] self-end rounded-[22px_22px_6px_22px] bg-ink-violet px-4 py-3 text-[14px] leading-[1.55] text-white">{b.content}</div>;
  }
  return (
    <div className="flex max-w-[90%] flex-col gap-2 self-start rounded-[22px_22px_22px_6px] bg-surface-soft px-4 py-3 text-[14px] leading-[1.55] text-text">
      {b.pending && b.content === '' ? (
        <span aria-hidden className="flex gap-1 py-1">
          <span className="size-1.5 animate-pulse rounded-full bg-purple" />
          <span className="size-1.5 animate-pulse rounded-full bg-purple [animation-delay:150ms]" />
          <span className="size-1.5 animate-pulse rounded-full bg-purple [animation-delay:300ms]" />
        </span>
      ) : (
        b.content.split('\n').map((line, i) => (
          <span key={i}>
            <Rich text={line} />
          </span>
        ))
      )}
      {b.failed && <span className="text-sm font-bold text-danger">This reply did not finish. Ask again to retry.</span>}
      {b.citations.map((c) => (
        <span key={c.chunk_id} className="inline-flex items-center gap-1.5 self-start rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-ink-violet">
          <FileText size={13} aria-hidden />
          {c.label}
          {c.page ? ` · p. ${c.page}` : ''}
        </span>
      ))}
    </div>
  );
}
