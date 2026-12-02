'use client';

import { countCards, getCourse, getDeck, reviewCard, type Flashcard, type ReviewRating, type StoodleyClient } from '@stoodley/core';
import { Check, RotateCcw, Shuffle, SlidersHorizontal, X } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { Button, ButtonLink, Card, cx, EmptyState, ErrorState, IconButton, IconLink, LoadingState, Mascot, Toggle } from '@/components';
import { invalidateQueries, useQuery } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';

import { demoStudyDeck, type StudyDeck } from './demo';
import { Dot, Kbd, useShortcuts } from './parts';

/** "Still learning" = Again (1), "Know it" = Good (3). Same mapping as the mobile study screen. */
const STILL_LEARNING: ReviewRating = 1;
const KNOW_IT: ReviewRating = 3;

async function loadStudyDeck(c: StoodleyClient, id: string): Promise<StudyDeck> {
  const deck = await getDeck(c, id);
  const course = await getCourse(c, deck.set.course_id).catch(() => null);
  return { set: deck.set, courseName: course?.name ?? '', counts: deck.counts, queue: deck.cards };
}

/** Grade a card with the FSRS scheduler in @stoodley/core. Resolves to the card's new state. */
async function gradeCard(c: StoodleyClient, card: Flashcard, rating: ReviewRating): Promise<number> {
  if (isDemo) {
    await demoResolve(true, 60);
    return rating === KNOW_IT ? 2 : 1;
  }
  const res = await reviewCard(c, card, rating);
  return res.card.state;
}

function shuffled<T>(items: T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

interface Review {
  cardId: string;
  rating: ReviewRating;
  prevState: number;
}

function Session({ deck }: { deck: StudyDeck }) {
  const [queue, setQueue] = useState<Flashcard[]>(deck.queue);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [history, setHistory] = useState<Review[]>([]);
  const [states, setStates] = useState<Record<string, number>>({});
  const [answerFirst, setAnswerFirst] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const total = queue.length;
  const card = queue[index];
  const done = index >= total;

  const learning = history.filter((h) => h.rating === STILL_LEARNING).length;
  const known = history.length - learning;
  let streak = 0;
  for (let i = history.length - 1; i >= 0 && history[i]!.rating === KNOW_IT; i--) streak++;

  const counts = useMemo(() => countCards(queue.map((c) => ({ ...c, state: states[c.id] ?? c.state }))), [queue, states]);

  useEffect(() => () => {
    invalidateQueries('deckStudy');
    invalidateQueries('deck');
    invalidateQueries('library');
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const flip = useCallback(() => {
    if (!done) setFlipped((f) => !f);
  }, [done]);

  const rate = useCallback(
    (rating: ReviewRating) => {
      if (!card) return;
      const prevState = states[card.id] ?? card.state;
      setHistory((h) => [...h, { cardId: card.id, rating, prevState }]);
      setFlipped(false);
      setIndex((i) => i + 1);
      setNotice(null);
      // Optimistic state, then the real FSRS result. A failed save never blocks the learner.
      setStates((s) => ({ ...s, [card.id]: rating === KNOW_IT ? 2 : 1 }));
      gradeCard(client, card, rating)
        .then((state) => setStates((s) => ({ ...s, [card.id]: state })))
        .catch(() => setNotice('That review could not be saved. It will show up again next time.'));
    },
    [card, states],
  );

  const undo = useCallback(() => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setStates((s) => ({ ...s, [last.cardId]: last.prevState }));
    setIndex((i) => i - 1);
    setFlipped(false);
  }, [history]);

  const reshuffle = useCallback(() => {
    setQueue((q) => [...q.slice(0, index), ...shuffled(q.slice(index))]);
    setFlipped(false);
  }, [index]);

  const restart = useCallback(() => {
    setIndex(0);
    setHistory([]);
    setFlipped(false);
  }, []);

  useShortcuts({
    ' ': flip,
    '1': done ? undefined : () => rate(STILL_LEARNING),
    '2': done ? undefined : () => rate(KNOW_IT),
    z: undo,
  });

  const remaining = Math.max(0, total - index);
  const pct = total ? (Math.min(index + 1, total) / total) * 100 : 0;
  const front = card ? (answerFirst ? card.back : card.front) : '';
  const back = card ? (answerFirst ? card.front : card.back) : '';
  const subtitle = deck.courseName ? `${deck.courseName} · Flashcards` : 'Flashcards';

  return (
    <div className="flex min-h-screen flex-col gap-6 px-[clamp(16px,4vw,56px)] pt-6 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconLink href="/library" label="Exit study">
            <X size={20} aria-hidden />
          </IconLink>
          <div>
            <p className="text-sm font-bold">{subtitle}</p>
            <h1 className="text-[22px] leading-[1.2] font-extrabold text-heading">{deck.set.title}</h1>
          </div>
        </div>
        <div className="flex max-w-[520px] min-w-[min(100%,320px)] flex-[1_1_320px] items-center gap-3">
          <div role="progressbar" aria-label="Deck progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(index, total)} className="h-2.5 flex-1 overflow-hidden rounded-[10px] bg-white">
            <div className="h-full rounded-[10px] bg-ink-violet transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-[15px] font-bold text-text">{`${Math.min(index + 1, total)} / ${total}`}</span>
        </div>
        <div className="relative flex gap-2">
          <IconButton label="Shuffle remaining cards" onClick={reshuffle} disabled={done}>
            <Shuffle size={20} aria-hidden />
          </IconButton>
          <IconButton label="Settings" aria-expanded={menuOpen} aria-haspopup="dialog" onClick={() => setMenuOpen((o) => !o)}>
            <SlidersHorizontal size={20} aria-hidden />
          </IconButton>
          {menuOpen && (
            <Card role="dialog" aria-label="Study settings" className="absolute top-[calc(100%+8px)] right-0 z-10 flex w-64 flex-col gap-3 p-4 shadow-float">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-bold text-text">Show answer first</span>
                <Toggle label="Show answer first" checked={answerFirst} onChange={(v) => { setAnswerFirst(v); setFlipped(false); }} />
              </div>
              <p className="text-sm text-body">Quiz yourself from the definition back to the term.</p>
            </Card>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-start gap-7">
        <div className="mx-auto flex min-w-0 flex-[999_1_520px] flex-col items-center gap-[22px]">
          {done ? (
            <div className="w-full max-w-[760px]">
              <EmptyState
                title="Deck complete"
                body={`${known} known, ${learning} still learning.`}
                action={
                  <div className="flex flex-wrap justify-center gap-3">
                    <Button variant="secondary" onClick={restart}>Study again</Button>
                    <ButtonLink href="/library">Back to library</ButtonLink>
                  </div>
                }
              />
            </div>
          ) : (
            <>
              <div className="flex w-full max-w-[760px] items-center justify-between gap-3 text-sm font-extrabold">
                <span className="flex items-center gap-2 text-[14px] text-warn-text">
                  <Dot className="bg-flame" />
                  {`Still learning · ${learning}`}
                </span>
                <span className="flex items-center gap-2 text-[14px] text-green-deep">
                  {`Known · ${known}`}
                  <Dot className="bg-success" />
                </span>
              </div>

              <button
                type="button"
                aria-label="Flip card"
                onClick={flip}
                className="flex min-h-[400px] w-full max-w-[760px] cursor-pointer flex-col gap-[18px] rounded-[36px] border border-card-border bg-white px-[clamp(20px,5vw,56px)] py-10 text-left text-text shadow-[0_30px_60px_rgba(74,31,184,0.16)]">
                {flipped ? (
                  <>
                    <span className="self-start rounded-full bg-green-bg px-3 py-[5px] text-[12px] font-extrabold text-green-deep">ANSWER</span>
                    <span className="text-[15px] font-semibold text-body">{front}</span>
                    <span className={cx('leading-[1.1] font-extrabold text-heading', back.length > 28 ? 'text-[30px] leading-[1.25]' : 'text-5xl')}>{back}</span>
                    {card?.explanation && <span className="text-[17px] leading-[1.6] text-text-soft">{card.explanation}</span>}
                    {card?.memory_tip && (
                      <span className="mt-auto flex items-center gap-2.5 rounded-tile bg-amber-bg px-4 py-3 text-[14px] font-semibold text-amber-deep">
                        {`Memory tip: "${card.memory_tip}"`}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="self-start rounded-full bg-tile px-3 py-[5px] text-[12px] font-extrabold text-ink-violet">QUESTION</span>
                    <span className="my-auto text-[clamp(24px,3vw,34px)] leading-[1.3] font-extrabold text-heading">{front}</span>
                    <span className="self-center text-sm font-bold text-body">Click the card or press Space to reveal the answer</span>
                  </>
                )}
              </button>

              <div className="flex w-full max-w-[760px] flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => rate(STILL_LEARNING)}
                  className="inline-flex h-[60px] flex-[1_1_200px] cursor-pointer items-center justify-center gap-2.5 rounded-full border-[1.5px] border-flame/40 bg-warn-soft text-base font-bold text-warn-text transition-colors hover:brightness-95">
                  <RotateCcw size={20} aria-hidden />
                  Still learning
                  <Kbd>1</Kbd>
                </button>
                <button
                  type="button"
                  onClick={flip}
                  className="inline-flex h-[60px] flex-[0_1_160px] cursor-pointer items-center justify-center gap-2.5 rounded-full border-[1.5px] border-border bg-white text-base font-bold text-heading transition-colors hover:bg-surface-soft">
                  Flip
                  <Kbd>Space</Kbd>
                </button>
                <button
                  type="button"
                  onClick={() => rate(KNOW_IT)}
                  className="inline-flex h-[60px] flex-[1_1_200px] cursor-pointer items-center justify-center gap-2.5 rounded-full bg-success text-base font-bold text-white transition-colors hover:brightness-110">
                  <Check size={20} aria-hidden />
                  Know it
                  <Kbd>2</Kbd>
                </button>
              </div>
              {notice && (
                <p role="status" className="text-sm font-semibold text-danger">
                  {notice}
                </p>
              )}
            </>
          )}
        </div>

        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          <Card className="flex flex-col gap-3.5">
            <h2 className="text-base font-extrabold text-text">Deck progress</h2>
            <div className="flex h-3 gap-[3px] overflow-hidden rounded-xl" aria-hidden>
              <div className="bg-success" style={{ flexGrow: counts.known }} />
              <div className="bg-flame" style={{ flexGrow: counts.learning }} />
              <div className="bg-border" style={{ flexGrow: counts.new }} />
            </div>
            <ul className="flex flex-col gap-2 text-[14px]">
              {[
                ['Known', counts.known, 'bg-success'],
                ['Learning', counts.learning, 'bg-flame'],
                ['New', counts.new, 'bg-border'],
              ].map(([label, n, dot]) => (
                <li key={label as string} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <Dot className={dot as string} />
                    {label}
                  </span>
                  <b className="font-extrabold">{n}</b>
                </li>
              ))}
            </ul>
          </Card>

          <div className="flex items-center gap-3 rounded-card border border-sidebar-border bg-tile p-5">
            <Mascot size={60} className="flex-none" />
            <div>
              <p className="text-[15px] font-extrabold text-heading">{streak >= 2 ? "You're on a roll!" : done ? 'Nice session!' : 'Keep going!'}</p>
              <p className="text-sm text-body">{streak >= 2 ? `${streak} right in a row. ` : ''}{done ? 'All cards reviewed.' : `${remaining} ${remaining === 1 ? 'card' : 'cards'} to go.`}</p>
            </div>
          </div>

          <Card className="flex flex-col gap-2">
            <h2 className="text-[15px] font-extrabold text-text">Shortcuts</h2>
            {[
              ['Flip card', 'Space'],
              ['Still learning', '1'],
              ['Know it', '2'],
              ['Undo', 'Z'],
            ].map(([label, key]) => (
              <div key={label} className="flex items-center justify-between gap-3 text-sm text-body">
                {label}
                <Kbd className="text-heading">{key}</Kbd>
              </div>
            ))}
          </Card>
        </aside>
      </div>
    </div>
  );
}

export function FlashcardsScreen() {
  const { deckId } = useParams<{ deckId: string }>();
  // A fresh key per visit so a new session always reads the latest card states.
  const [session] = useState(() => String(Date.now()));
  const { data, loading, error, reload } = useQuery(['deckStudy', deckId, session], (c) => loadStudyDeck(c, deckId), {
    demo: demoStudyDeck,
    enabled: !!deckId,
  });

  if (error && !data) {
    return (
      <div className="flex flex-col gap-6 px-[clamp(16px,4vw,56px)] pt-6 pb-12">
        <IconLink href="/library" label="Exit study">
          <X size={20} aria-hidden />
        </IconLink>
        <ErrorState message={error} onRetry={reload} />
      </div>
    );
  }
  if (loading || !data) {
    return (
      <div className="flex flex-col gap-6 px-[clamp(16px,4vw,56px)] pt-6 pb-12">
        <IconLink href="/library" label="Exit study">
          <X size={20} aria-hidden />
        </IconLink>
        <LoadingState label="Getting your cards" />
      </div>
    );
  }
  if (data.queue.length === 0) {
    return (
      <div className="flex flex-col gap-6 px-[clamp(16px,4vw,56px)] pt-6 pb-12">
        <IconLink href="/library" label="Exit study">
          <X size={20} aria-hidden />
        </IconLink>
        <EmptyState title="No cards in this deck yet" body="Add some cards or generate a deck from your notes, then come back to study." action={<ButtonLink href="/library">Back to library</ButtonLink>} />
      </div>
    );
  }
  return <Session deck={data} />;
}
