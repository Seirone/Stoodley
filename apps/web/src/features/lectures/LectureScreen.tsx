'use client';

import type { MaterialBookmark, NotesContent } from '@stoodley/core';
import { Bookmark, Download, ExternalLink, Pause, Play } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';

import { Button, ButtonLink, Card, EmptyState, ErrorState, LoadingState, cx } from '@/components';
import { accent } from '@/lib/styles';
import { useQuery } from '@/hooks/use-query';

import { getMaterialBundle } from './api';
import { demoBundleFor } from './demo';
import { materialErrorCopy, youtubeEmbed, youtubeIdOf } from './link';
import { clock, minutesOf, shortDate } from './format';
import { RecordButton } from './RecordButton';
import type { MaterialBundle } from './types';


export function LectureScreen() {
  const { materialId } = useParams<{ materialId: string }>();
  const { data, loading, error, reload } = useQuery(['lecture', materialId], (c) => getMaterialBundle(c, materialId), { demo: () => demoBundleFor(materialId), enabled: !!materialId });
  if (loading) return <LoadingState label="Loading lecture" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState title="Lecture not found" action={<ButtonLink href="/lectures">All lectures</ButtonLink>} />;
  return <Lecture key={data.material.id} bundle={data} onReload={reload} />;
}

const SPEEDS = [1, 1.25, 1.5, 2];
const BARS = Array.from({ length: 54 }, (_, i) => Math.round(10 + 34 * Math.abs(Math.sin(i * 0.83) * Math.cos(i * 0.31 + 1))));

type Tab = 'notes' | 'cards' | 'quiz' | 'summary';

function Lecture({ bundle, onReload }: { bundle: MaterialBundle; onReload: () => void }) {
  const { material, course, notes, bookmarks, cards, sets, audioUrl } = bundle;
  const router = useRouter();
  const segments = useMemo(() => material.transcript ?? [], [material.transcript]);
  const duration = material.duration_seconds ?? segments[segments.length - 1]?.end ?? 0;

  const [cur, setCur] = useState(Math.min(bundle.startSeconds, duration));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(bundle.startSpeed);
  const [tab, setTab] = useState<Tab>('notes');
  const [query, setQuery] = useState<string | null>(null);
  const [shown, setShown] = useState(200);
  const audio = useRef<HTMLMediaElement>(null);
  // YouTube links play in an iframe we cannot read the time from, so seeking reloads it at the new start
  const ytId = youtubeIdOf(material.source_url);
  const [ytStart, setYtStart] = useState(0);
  const activeRow = useRef<HTMLButtonElement>(null);

  // simulated clock when there is no audio file (demo, or a material without audio)
  useEffect(() => {
    if (!playing || audioUrl) return;
    const t = setInterval(() => {
      setCur((c) => {
        const next = c + 0.25 * speed;
        return duration && next >= duration ? duration : next;
      });
    }, 250);
    return () => clearInterval(t);
  }, [playing, audioUrl, speed, duration]);


  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed;
  }, [speed]);

  const seek = (s: number) => {
    const v = Math.max(0, duration ? Math.min(duration, s) : s);
    setCur(v);
    if (ytId) setYtStart(v);
    if (audio.current) audio.current.currentTime = v;
  };

  const toggle = () => {
    const a = audio.current;
    if (a) {
      if (playing) a.pause();
      else void a.play().catch(() => setPlaying(false));
    }
    if (!playing && duration && cur >= duration) seek(0);
    setPlaying(!playing);
  };

  const activeIndex = segments.reduce((acc, s, i) => (s.start <= cur ? i : acc), -1);
  useEffect(() => {
    if (playing) activeRow.current?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, playing]);

  const meta = [
    course.name,
    shortDate(material.recorded_at ?? material.created_at),
    minutesOf(material.duration_seconds),
    ytId ? 'YouTube' : material.kind === 'recording' ? 'recorded live' : material.kind === 'video' ? 'video' : 'audio',
  ].filter(Boolean);

  const flashSet = sets.find((s) => s.kind === 'flashcards' && s.status === 'ready');
  const quizSet = sets.find((s) => s.kind === 'quiz' && s.status === 'ready');
  const cardCount = flashSet?.item_count ?? 0;
  const quizCount = quizSet?.item_count ?? 0;

  const q = query?.trim().toLowerCase() ?? '';
  const filtered = segments.map((s, i) => ({ s, i })).filter(({ s }) => !q || s.text.toLowerCase().includes(q));

  const exportNotes = () => {
    const md = notesMarkdown(material.title, meta.join(' · '), notes, segments);
    const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${material.title.replace(/[^\w -]+/g, '').trim() || 'lecture'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isPlaying = playing && (!!audioUrl || !duration || cur < duration);
  const isVideoLink = !ytId && material.kind === 'video' && !!material.source_url;
  const pending = material.status !== 'ready';
  const pct = duration ? cur / duration : 0;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-bold text-body">
            <span aria-hidden className={cx('size-2.5 rounded-[4px]', accent(course.color).solid)} />
            {meta.join(' · ')}
          </p>
          <h1 className="mt-1 text-[30px] leading-[1.15] font-extrabold tracking-[-0.025em] text-heading">{material.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {material.source_url && (
            <ButtonLink href={material.source_url} variant="secondary" target="_blank" rel="noopener noreferrer" icon={<ExternalLink size={20} aria-hidden />}>
              Open original
            </ButtonLink>
          )}
          <Button variant="secondary" icon={<Download size={20} aria-hidden />} onClick={exportNotes}>
            Export
          </Button>
          <RecordButton courseId={course.id} onSaved={(id) => router.push(`/lectures/${id}`)} />
        </div>
      </header>

      {pending && (
        <p role="status" className="rounded-tile bg-warn-soft px-4 py-3 text-sm font-bold text-warn-text">
          {material.status === 'failed' ? materialErrorCopy(material.error) : 'Still processing. The transcript and notes appear when it finishes.'}{' '}
          {material.status !== 'failed' && (
            <button type="button" onClick={onReload} className="cursor-pointer underline">
              Refresh
            </button>
          )}
        </p>
      )}

      {ytId && !(material.status === 'failed' && material.error === 'link_unavailable') && (
        <div className="aspect-video w-full max-w-[880px] overflow-hidden rounded-card border border-card-border bg-ink-violet shadow-card">
          <iframe
            key={ytStart}
            src={youtubeEmbed(ytId, ytStart)}
            title={`${material.title} (YouTube video)`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            className="size-full border-0"
          />
        </div>
      )}
      {isVideoLink && audioUrl && (
        <video
          ref={audio as RefObject<HTMLVideoElement>}
          src={audioUrl}
          preload="metadata"
          playsInline
          onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
          onEnded={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          className="aspect-video w-full max-w-[880px] rounded-card bg-ink-violet"
        />
      )}
      {!ytId && (
      <Card className="flex flex-wrap items-center gap-3.5 px-[18px] py-3.5">
          {audioUrl && !isVideoLink && <audio ref={audio} src={audioUrl} preload="metadata" onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)} onEnded={() => setPlaying(false)} />}
          <button
            type="button"
            aria-label={isPlaying ? 'Pause recording' : 'Play recording'}
            onClick={toggle}
            className="flex size-12 flex-none cursor-pointer items-center justify-center rounded-full bg-ink-violet text-white transition-colors hover:bg-heading">
            {isPlaying ? <Pause size={20} fill="currentColor" aria-hidden /> : <Play size={20} fill="currentColor" strokeWidth={0} aria-hidden />}
          </button>
          <span className="text-sm font-extrabold text-text tabular-nums">{clock(cur)}</span>
          <Waveform pct={pct} duration={duration} cur={cur} onSeek={seek} />
          <span className="text-sm font-extrabold text-text tabular-nums">{clock(duration)}</span>
          <button
            type="button"
            aria-label={`Playback speed ${speed}×. Change speed`}
            onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1)}
            className="cursor-pointer rounded-full bg-tile px-3 py-1.5 text-[13px] font-extrabold text-ink-violet transition-colors hover:bg-lavender">
            {speed}×
          </button>
        </Card>
      )}

      <div className="flex flex-wrap items-start gap-5">
        <section aria-label="Transcript" className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
          <Card className="flex flex-col gap-1.5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1 pb-2">
              <h2 className="text-base font-bold">Transcript</h2>
              <p className="text-sm font-bold text-body">
                <button type="button" onClick={() => setQuery(query === null ? '' : null)} aria-expanded={query !== null} className="cursor-pointer font-bold hover:text-heading">
                  Search
                </button>
                {' · '}
                {bookmarks.length} {bookmarks.length === 1 ? 'bookmark' : 'bookmarks'}
              </p>
            </div>
            {query !== null && (
              <label className="mx-1 mb-1 block">
                <span className="sr-only">Search transcript</span>
                <input
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search the transcript"
                  className="h-10 w-full rounded-full border-[1.5px] border-border px-4 text-sm text-text placeholder:text-placeholder focus:border-purple focus:outline-none"
                />
              </label>
            )}
            <div className="flex max-h-[560px] flex-col gap-1.5 overflow-y-auto">
              {segments.length === 0 ? (
                <p className="px-2.5 py-4 text-sm text-body">{pending ? 'The transcript is on its way.' : 'There is no transcript for this lecture.'}</p>
              ) : filtered.length === 0 ? (
                <p className="px-2.5 py-4 text-sm text-body">No lines match “{query}”.</p>
              ) : (
                filtered.slice(0, shown).map(({ s, i }) => {
                  const next = segments[i + 1];
                  const marks = bookmarks.filter((b) => b.at_seconds >= s.start && (next ? b.at_seconds < next.start : true));
                  const active = i === activeIndex;
                  return (
                    <div key={i} className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        ref={active ? activeRow : undefined}
                        aria-current={active ? 'true' : undefined}
                        onClick={() => seek(s.start)}
                        className={cx('flex cursor-pointer gap-3 rounded-[14px] px-2.5 py-2 text-left text-[14px] leading-[1.55] transition-colors', active ? 'bg-tile text-text' : 'text-text-soft hover:bg-surface-soft')}>
                        <span className={cx('w-11 flex-none pt-0.5 text-[12px] font-extrabold tabular-nums', active ? 'text-ink-violet' : 'text-body')}>{clock(s.start)}</span>
                        <span className={active ? 'font-semibold' : undefined}>{s.text}</span>
                      </button>
                      {marks.map((b) => (
                        <div key={b.id} className="px-2.5">
                          <BookmarkChip>Bookmark · {b.label.split(' from ')[0]}</BookmarkChip>
                        </div>
                      ))}
                    </div>
                  );
                })
              )}
              {filtered.length > shown && (
                <Button variant="secondary" size="sm" className="self-center" onClick={() => setShown((n) => n + 200)}>
                  Show more
                </Button>
              )}
            </div>
          </Card>
        </section>

        <section aria-label="Lecture notes" className="flex min-w-0 flex-[1.4_1_440px] flex-col gap-4">
          <div role="tablist" aria-label="Lecture study material" className="flex flex-wrap gap-1 self-start rounded-full bg-segment-bg p-1">
            {(
              [
                ['notes', 'Notes'],
                ['cards', cardCount ? `Flashcards · ${cardCount}` : 'Flashcards'],
                ['quiz', quizCount ? `Quiz · ${quizCount}` : 'Quiz'],
                ['summary', 'Summary'],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cx(
                  'h-[38px] cursor-pointer rounded-full px-[18px] text-[14px] font-bold transition-colors',
                  tab === k ? 'bg-white text-heading shadow-[0_1px_4px_rgba(31,17,71,0.12)]' : 'text-body hover:text-heading',
                )}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'notes' && <NotesTab notes={notes} bookmarks={bookmarks} pending={pending} onSeek={seek} />}
          {tab === 'cards' && <CardsTab cards={cards} count={cardCount} setId={flashSet?.id} />}
          {tab === 'quiz' && <QuizTab count={quizCount} setId={quizSet?.id} />}
          {tab === 'summary' && <SummaryTab notes={notes} />}
        </section>
      </div>
    </div>
  );
}

function Waveform({ pct, duration, cur, onSeek }: { pct: number; duration: number; cur: number; onSeek: (s: number) => void }) {
  const played = Math.round(BARS.length * pct);
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(cur)}
      aria-valuetext={`${clock(cur)} of ${clock(duration)}`}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onSeek(((e.clientX - r.left) / r.width) * duration);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') onSeek(cur + 5);
        else if (e.key === 'ArrowLeft') onSeek(cur - 5);
        else return;
        e.preventDefault();
      }}
      className="flex h-12 min-w-[120px] flex-1 cursor-pointer items-center gap-[3px] overflow-hidden rounded-sm">
      {BARS.map((h, i) => (
        <span key={i} style={{ height: h }} className={cx('w-1 flex-none rounded-[4px]', i < played ? 'bg-ink-violet' : 'bg-check-border')} />
      ))}
    </div>
  );
}

function BookmarkChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-amber-bg px-2.5 py-[5px] text-[12px] font-extrabold text-amber-deep">
      <Bookmark size={14} aria-hidden />
      {children}
    </span>
  );
}

const FORMULA = /^[^.!?]{2,48}=.*$/;
const isBullet = (l: string) => /^\s*([-•*]|\d+[.)])\s+/.test(l);
const stripBullet = (l: string) => l.replace(/^\s*([-•*]|\d+[.)])\s+/, '');

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*.+?\*\*)/g);
  return (
    <>
      {parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <b key={i} className="font-extrabold">{p.slice(2, -2)}</b> : <span key={i}>{p}</span>))}
    </>
  );
}

function NotesTab({ notes, bookmarks, pending, onSeek }: { notes: NotesContent | null; bookmarks: MaterialBookmark[]; pending: boolean; onSeek: (s: number) => void }) {
  if (!notes || notes.sections.length === 0) {
    return <EmptyState title={pending ? 'Notes are on the way' : 'No notes yet'} body={pending ? 'They appear here once the lecture is processed.' : 'Generate notes from this lecture to see them here.'} />;
  }
  return (
    <>
      {notes.sections.map((sec, i) => {
        const lines = sec.body.split('\n').map((l) => l.trim()).filter(Boolean);
        const formula = lines.filter((l) => !isBullet(l) && FORMULA.test(l));
        const rest = lines.filter((l) => !formula.includes(l));
        const start = sec.start_seconds;
        const nextStart = notes.sections[i + 1]?.start_seconds;
        const marks = start === undefined ? [] : bookmarks.filter((b) => b.at_seconds >= start && (nextStart === undefined || b.at_seconds < nextStart));
        return (
          <Card key={i} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-[17px] font-extrabold text-heading">
                {i + 1}. {sec.title}
              </h3>
              {start !== undefined && (
                <button type="button" aria-label={`Jump to ${clock(start)}`} onClick={() => onSeek(start)} className="cursor-pointer rounded-full bg-tile px-[9px] py-[3px] text-[12px] font-extrabold text-ink-violet transition-colors hover:bg-lavender">
                  {clock(start)}
                </button>
              )}
            </div>
            {rest.map((l, j) => (
              <p key={j} className="flex gap-2.5 text-[15px] leading-[1.55] text-reading">
                <span aria-hidden className="mt-2 size-[7px] flex-none rounded-full bg-purple" />
                <span>
                  <Inline text={isBullet(l) ? stripBullet(l) : l} />
                </span>
              </p>
            ))}
            {formula.length > 0 && (
              <div className="rounded-tile bg-surface-soft px-4 py-3.5 text-[15px] leading-[1.8] font-bold text-heading">
                {formula.map((l, j) => (
                  <div key={j}>{l}</div>
                ))}
              </div>
            )}
            {sec.exam_hint && <BookmarkChip>{sec.exam_hint}</BookmarkChip>}
            {marks.map((b) => (
              <BookmarkChip key={b.id}>
                {clock(b.at_seconds)} · {b.label}
              </BookmarkChip>
            ))}
          </Card>
        );
      })}
    </>
  );
}

function CardsTab({ cards, count, setId }: { cards: MaterialBundle['cards']; count: number; setId: string | undefined }) {
  if (!setId) return <EmptyState title="No flashcards yet" body="Create flashcards from this lecture and they show up here." action={<ButtonLink href="/create">Create study set</ButtonLink>} />;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-bold text-body">{count} cards from this lecture</p>
        <ButtonLink href={`/flashcards/${setId}`}>Study flashcards</ButtonLink>
      </div>
      {cards.slice(0, 12).map((c) => (
        <Card key={c.id} className="flex flex-col gap-1.5 p-4">
          <p className="text-[15px] font-bold text-heading">{c.front}</p>
          <p className="text-[14px] leading-[1.55] text-text-soft">{c.back}</p>
        </Card>
      ))}
    </>
  );
}

function QuizTab({ count, setId }: { count: number; setId: string | undefined }) {
  if (!setId) return <EmptyState title="No quiz yet" body="Create a quiz from this lecture and it shows up here." action={<ButtonLink href="/create">Create study set</ButtonLink>} />;
  return (
    <Card className="flex flex-col items-start gap-3">
      <h3 className="text-[17px] font-extrabold text-heading">{count}-question quiz</h3>
      <p className="text-[15px] leading-[1.55] text-text-soft">Test yourself on what was covered in this lecture.</p>
      <ButtonLink href={`/quiz/${setId}`}>Start quiz</ButtonLink>
    </Card>
  );
}

function SummaryTab({ notes }: { notes: NotesContent | null }) {
  if (!notes) return <EmptyState title="No summary yet" body="The summary appears once notes are generated." />;
  return (
    <>
      <Card className="flex flex-col gap-3">
        <h3 className="text-[17px] font-extrabold text-heading">Summary</h3>
        <p className="text-[15px] leading-[1.55] text-reading">{notes.summary}</p>
        {notes.key_points.map((k) => (
          <p key={k} className="flex gap-2.5 text-[15px] leading-[1.55] text-reading">
            <span aria-hidden className="mt-2 size-[7px] flex-none rounded-full bg-purple" />
            {k}
          </p>
        ))}
      </Card>
      {notes.key_terms.length > 0 && (
        <Card className="flex flex-col gap-3">
          <h3 className="text-[17px] font-extrabold text-heading">Key terms</h3>
          {notes.key_terms.map((t) => (
            <p key={t.term} className="text-[15px] leading-[1.55] text-reading">
              <b className="font-extrabold text-heading">{t.term}</b>: {t.definition}
            </p>
          ))}
        </Card>
      )}
    </>
  );
}

function notesMarkdown(title: string, meta: string, notes: NotesContent | null, segments: { start: number; text: string }[]): string {
  const out = [`# ${title}`, meta, ''];
  if (notes) {
    out.push('## Summary', notes.summary, '');
    notes.sections.forEach((s, i) => out.push(`## ${i + 1}. ${s.title}${s.start_seconds !== undefined ? ` (${clock(s.start_seconds)})` : ''}`, s.body, ''));
  }
  if (segments.length) out.push('## Transcript', ...segments.map((s) => `[${clock(s.start)}] ${s.text}`));
  return out.join('\n');
}
