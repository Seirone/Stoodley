'use client';

import type { QuizAttempt } from '@stoodley/core';
import { Check, ChevronRight, Clock, Flag, X } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button, ButtonLink, Card, cx, EmptyState, ErrorState, IconLink, LoadingState, Mascot, ProgressBar } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { friendlyError } from '@/lib/supabase';

import { demoQuiz, type QuizData } from './demo';
import { Kbd, ScoreRing, WrittenTestCard, clock, useShortcuts } from './parts';
import { beginAttempt, finishAttempt, loadQuiz, recordAnswer, SECONDS_PER_QUESTION } from './quizData';

const POLL_MS = 3000;

const letter = (i: number) => String.fromCharCode(65 + i);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface Answer {
  selected: number;
  correct: boolean;
}

function QuizSession({ data, timedMode }: { data: QuizData; timedMode: boolean }) {
  const router = useRouter();
  const { set, questions, topics } = data;
  const total = questions.length;

  const [attempt, setAttempt] = useState<QuizAttempt | null>(null);
  const [attemptError, setAttemptError] = useState<string | null>(null);
  const startedRef = useRef(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (startedRef.current || attemptError) return;
    startedRef.current = true;
    beginAttempt(client, set.id, timedMode, total)
      .then((a) => {
        shownAt.current = Date.now();
        setAttempt(a);
      })
      .catch((e) => {
        startedRef.current = false;
        setAttemptError(friendlyError(e));
      });
  }, [attemptError, set.id, timedMode, total]);

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [flagged, setFlagged] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const question = questions[index];
  const answer = question ? answers[question.id] : undefined;
  const answeredCount = Object.keys(answers).length;
  const rightCount = Object.values(answers).filter((a) => a.correct).length;
  const wrongCount = answeredCount - rightCount;
  const limit = timedMode ? total * SECONDS_PER_QUESTION : null;

  useEffect(() => {
    if (!attempt || finished) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [attempt, finished]);

  const finish = useCallback(async () => {
    if (!attempt || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const id = await finishAttempt(client, { attempt, questions, answers, seconds: elapsed });
      setFinished(true);
      router.push(`/quiz/${set.id}/results?attempt=${id}`);
    } catch (e) {
      setActionError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }, [attempt, busy, questions, answers, elapsed, router, set.id]);

  // Timed mode: the total time ran out, so score what has been answered.
  const expiredRef = useRef(false);
  useEffect(() => {
    if (limit !== null && elapsed >= limit && !finished && !expiredRef.current) {
      expiredRef.current = true;
      void finish();
    }
  }, [elapsed, limit, finished, finish]);

  const choose = useCallback(
    async (i: number) => {
      if (!question || !attempt || busy || answers[question.id] || i >= question.choices.length) return;
      setBusy(true);
      setActionError(null);
      try {
        const correct = await recordAnswer(client, { attemptId: attempt.id, question, selected: i, timeMs: Date.now() - shownAt.current });
        setAnswers((a) => ({ ...a, [question.id]: { selected: i, correct } }));
      } catch (e) {
        setActionError(friendlyError(e));
      } finally {
        setBusy(false);
      }
    },
    [question, attempt, busy, answers],
  );

  const isLast = index === total - 1;
  const next = useCallback(() => {
    if (!answer) return;
    if (isLast) void finish();
    else {
      setIndex((i) => i + 1);
      setActionError(null);
      shownAt.current = Date.now();
    }
  }, [answer, isLast, finish]);

  const toggleFlag = useCallback(() => {
    if (!question) return;
    setFlagged((f) => {
      const n = new Set(f);
      if (!n.delete(question.id)) n.add(question.id);
      return n;
    });
  }, [question]);

  useShortcuts({
    '1': finished ? undefined : () => void choose(0),
    '2': finished ? undefined : () => void choose(1),
    '3': finished ? undefined : () => void choose(2),
    '4': finished ? undefined : () => void choose(3),
    enter: finished ? undefined : next,
    arrowright: finished ? undefined : next,
    f: finished ? undefined : toggleFlag,
  });

  const percent = answeredCount ? Math.round((rightCount / answeredCount) * 100) : 0;
  const topicName = (id: string | null) => topics.find((t) => t.id === id)?.name;
  const subtitle = [data.courseName, 'Practice quiz', cap(set.difficulty ?? 'medium')].filter(Boolean).join(' · ');
  const quitHref = `/courses/${set.course_id}`;
  const onQuit = (e: React.MouseEvent) => {
    if (!finished && answeredCount > 0 && !window.confirm('Quit quiz? Your answers so far are saved, but this attempt will not be scored.')) e.preventDefault();
  };

  const header = (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <IconLink href={quitHref} label="Quit quiz" onClick={onQuit}>
          <X size={20} aria-hidden />
        </IconLink>
        <div>
          <p className="text-sm font-bold">{subtitle}</p>
          <p className="text-[22px] leading-[1.2] font-extrabold text-heading">{set.title}</p>
        </div>
      </div>
      <div className="flex max-w-[480px] min-w-[min(100%,300px)] flex-[1_1_300px] items-center gap-3">
        <ProgressBar value={finished ? 1 : (index + 1) / total} label="Quiz progress" trackClass="bg-white" className="h-2.5 rounded-[10px]" />
        <span className="text-[15px] font-bold text-text">{finished ? `${total} / ${total}` : `${index + 1} / ${total}`}</span>
      </div>
      <span role="timer" aria-label={limit !== null ? 'Time left' : 'Time elapsed'} className="flex items-center gap-2 rounded-full border-[1.5px] border-border bg-white px-4 py-2.5 text-[15px] font-extrabold tabular-nums">
        <Clock size={20} aria-hidden />
        {clock(limit !== null ? limit - elapsed : elapsed)}
      </span>
    </header>
  );

  let body: React.ReactNode;
  if (attemptError) {
    body = <ErrorState message={attemptError} onRetry={() => setAttemptError(null)} />;
  } else if (!attempt || !question) {
    body = <LoadingState label="Starting quiz" />;
  } else {
    const correctNow = answer?.correct;
    body = (
      <div className="flex flex-wrap items-start gap-7">
        <div className="flex min-w-0 max-w-[880px] flex-[999_1_540px] flex-col gap-[18px]">
          <span className="self-start rounded-full bg-blue-bg px-3.5 py-1.5 text-[13px] font-extrabold text-blue-deep">
            {`Question ${index + 1}${topicName(question.topic_id) ? ` · ${topicName(question.topic_id)}` : ''}`}
          </span>
          <h1 className="m-0 text-[clamp(26px,3vw,34px)] leading-[1.3] font-extrabold text-heading">{question.prompt}</h1>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-3">
            {question.choices.map((choice, i) => {
              const isCorrect = !!answer && i === question.correct_index;
              const isWrong = !!answer && i === answer.selected && !answer.correct;
              return (
                <button
                  key={`${question.id}-${i}`}
                  type="button"
                  aria-disabled={!!answer || busy}
                  onClick={() => void choose(i)}
                  className={cx(
                    'flex w-full items-center gap-3.5 rounded-[20px] border-[1.5px] px-[18px] py-4 text-left text-[17px] font-semibold text-text',
                    isCorrect ? 'border-success bg-success-soft' : isWrong ? 'border-danger bg-danger-soft' : 'border-card-border bg-white',
                    !answer && 'cursor-pointer transition-colors hover:border-border hover:bg-surface-soft',
                    answer && 'cursor-default',
                  )}>
                  <span className={cx('flex size-9 flex-none items-center justify-center rounded-full text-sm font-extrabold', isCorrect ? 'bg-success text-white' : isWrong ? 'bg-danger text-white' : 'bg-tile text-ink-violet')}>{letter(i)}</span>
                  <span className="flex-1">{choice}</span>
                  {!answer && <Kbd className="text-body">{i + 1}</Kbd>}
                  {isCorrect && <Check size={20} aria-hidden className="text-success" />}
                  {isWrong && <X size={20} aria-hidden className="text-danger" />}
                </button>
              );
            })}
          </div>

          {answer && (
            <div role="status" className={cx('flex items-start gap-4 rounded-card border p-[22px]', correctNow ? 'border-green-bg bg-success-soft' : 'border-danger-soft bg-danger-soft')}>
              <Mascot size={56} className="flex-none" />
              <div className="flex min-w-0 flex-col gap-2">
                <p className={cx('text-lg font-extrabold', correctNow ? 'text-green-deep' : 'text-danger')}>{correctNow ? 'Correct! Nice work.' : 'Not quite.'}</p>
                <p className="m-0 text-[15px] leading-[1.6] text-text">{question.explanation}</p>
                <p className="text-sm font-bold">
                  {question.source_label ? `Source: ${question.source_label} · ` : ''}
                  <Link href="/tutor">Ask the tutor about this</Link>
                </p>
              </div>
            </div>
          )}
          {actionError && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {actionError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="secondary" className="h-[52px] px-[22px] text-base" aria-pressed={flagged.has(question.id)} onClick={toggleFlag} icon={<Flag size={20} aria-hidden fill={flagged.has(question.id) ? 'currentColor' : 'none'} />}>
              {flagged.has(question.id) ? 'Flagged' : 'Flag question'}
            </Button>
            <Button className="h-[52px] px-6 text-base" disabled={!answer} loading={busy && !!answer} onClick={next}>
              {isLast ? 'See results' : 'Next question'}
              <ChevronRight size={20} aria-hidden />
            </Button>
          </div>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-body">
            <Kbd className="text-heading">1</Kbd>–<Kbd className="text-heading">4</Kbd> answer · <Kbd className="text-heading">Enter</Kbd> next · <Kbd className="text-heading">F</Kbd> flag
          </p>
        </div>

        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          <Card className="flex flex-col gap-3.5 p-[22px]">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-text">Questions</h2>
              <span className="text-sm font-extrabold">{`${rightCount} right · ${wrongCount} wrong`}</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, i) => {
                const a = answers[q.id];
                const current = i === index;
                return (
                  <button
                    key={q.id}
                    type="button"
                    aria-label={`Question ${i + 1}${a ? (a.correct ? ', correct' : ', wrong') : ''}${flagged.has(q.id) ? ', flagged' : ''}`}
                    aria-current={current ? 'step' : undefined}
                    disabled={!a && !current}
                    onClick={() => setIndex(i)}
                    className={cx(
                      'h-10 rounded-xl text-sm font-extrabold',
                      current ? 'bg-ink-violet text-white' : a ? (a.correct ? 'bg-green-bg text-green-deep' : 'bg-danger-soft text-danger') : 'border-[1.5px] border-border bg-white text-body',
                      (a || current) && 'cursor-pointer',
                      flagged.has(q.id) && 'ring-2 ring-flame',
                    )}>
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </Card>

          <Card className="flex flex-col gap-3 p-[22px]">
            <h2 className="text-base font-extrabold text-text">Live score</h2>
            <div className="flex items-center gap-3">
              <ScoreRing percent={percent} size={84} />
              <p className="text-sm leading-[1.5] text-body">
                {answeredCount
                  ? `${rightCount} of ${answeredCount} answered correctly.${data.bestPercent !== null ? ` Your best on this quiz is ${data.bestPercent}%.` : ''}`
                  : `Answer a question to see your score.${data.bestPercent !== null ? ` Your best on this quiz is ${data.bestPercent}%.` : ''}`}
              </p>
            </div>
          </Card>

          <WrittenTestCard />
        </aside>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col gap-6 px-[clamp(16px,4vw,56px)] pt-6 pb-12">
      {header}
      {body}
    </div>
  );
}

export function QuizScreen() {
  const { quizId } = useParams<{ quizId: string }>();
  const timedMode = useSearchParams().get('timed') === '1';
  const quiz = useQuery(['quiz', quizId], (c) => loadQuiz(c, quizId), { demo: demoQuiz, enabled: !!quizId });
  const status = quiz.data?.set.status;
  const { refresh } = quiz;

  useEffect(() => {
    if (status !== 'queued' && status !== 'generating') return;
    const id = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [status, refresh]);

  const exit = useMemo(
    () => (
      <IconLink href="/library" label="Quit quiz">
        <X size={20} aria-hidden />
      </IconLink>
    ),
    [],
  );
  const frame = (child: React.ReactNode) => (
    <div className="flex flex-col gap-6 px-[clamp(16px,4vw,56px)] pt-6 pb-12">
      {exit}
      {child}
    </div>
  );

  if (quiz.error && !quiz.data) return frame(<ErrorState message={quiz.error} onRetry={quiz.reload} />);
  if (quiz.loading || !quiz.data) return frame(<LoadingState label="Loading your quiz" />);
  if (status === 'failed') return frame(<ErrorState message={quiz.data.set.error ?? 'The quiz could not be generated.'} onRetry={quiz.reload} />);
  if (status === 'queued' || status === 'generating') return frame(<LoadingState label="Generating your quiz. This usually takes under a minute." />);
  if (quiz.data.questions.length === 0) {
    return frame(<EmptyState title="This quiz has no questions" action={<ButtonLink href="/create">Create a quiz</ButtonLink>} />);
  }
  return <QuizSession data={quiz.data} timedMode={timedMode} />;
}
