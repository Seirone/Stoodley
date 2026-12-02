'use client';

import { ChevronLeft, ChevronRight, Layers, Minus, Play, Plus, MessageCircle, CircleHelp } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { ButtonLink, Card, cx, ErrorState, IconButton, LoadingState, Mascot, SegmentedControl } from '@/components';
import { useQuery } from '@/hooks/use-query';

import { loadNotes, type NotesPageData } from './actions';
import { demoLibrary, demoNotes } from './demo';

type Tab = 'summary' | 'terms' | 'sections';
const demoPage: NotesPageData = { ...demoNotes, siblings: demoLibrary };
const ZOOM_MIN = 80;
const ZOOM_MAX = 160;

function Terms({ terms }: { terms: { term: string; definition: string }[] }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-2.5">
      {terms.map((t) => (
        <div key={t.term} className="flex flex-col gap-1 rounded-[18px] bg-surface-soft p-3.5">
          <b className="text-[15px]">{t.term}</b>
          <span className="text-sm text-body">{t.definition}</span>
        </div>
      ))}
    </div>
  );
}

/** Left panel: the source document. Pages come from the notes sections (the real PDF renderer is out of scope). */
function SourcePanel({ data }: { data: NotesPageData }) {
  const sections = data.content.sections;
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(110);
  const sec = sections[Math.min(idx, sections.length - 1)];
  const total = data.source?.page_count ?? null;
  const fileName = data.source?.title ?? data.set.title;
  const ext = data.source ? 'PDF' : 'NOTE';

  return (
    <section aria-label="Source document" className="flex min-w-0 flex-[1_1_380px] flex-col gap-3 rounded-card bg-lavender p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden className="flex size-8 flex-none items-center justify-center rounded-[10px] bg-pink-bg text-[10px] font-extrabold text-pink-fg">
            {ext}
          </span>
          <b className="min-w-0 truncate text-sm">{fileName}</b>
        </div>
        {sec && <span className="text-sm font-bold text-body">{`Page ${sec.page ?? idx + 1}${total ? ` / ${total}` : ''}`}</span>}
      </div>
      {sec ? (
        <article className="flex flex-col gap-3 rounded-lg bg-white p-7 font-serif text-text shadow-[0_6px_20px_rgba(31,17,71,0.12)]" style={{ fontSize: `${(14 * zoom) / 100}px` }}>
          <span className="font-sans text-[11px] font-bold tracking-wide text-muted uppercase">{`${data.courseName} · ${data.set.title}`}</span>
          <h2 className="font-bold leading-tight" style={{ fontSize: '1.7em' }}>
            {sec.title}
          </h2>
          <p className="leading-[1.7]">{sec.body}</p>
          {sec.exam_hint && (
            <p className="leading-[1.7]">
              <b>Exam tip:</b> <mark className="bg-amber-bg px-0.5">{sec.exam_hint}</mark>
            </p>
          )}
        </article>
      ) : (
        <p className="rounded-lg bg-white p-7 text-p text-body">No preview available for this document yet.</p>
      )}
      <div className="flex items-center justify-center gap-2">
        <IconButton label="Previous page" disabled={idx <= 0} onClick={() => setIdx((i) => Math.max(0, i - 1))} className="size-10 disabled:opacity-40">
          <ChevronLeft size={20} aria-hidden />
        </IconButton>
        <IconButton label="Zoom out" disabled={zoom <= ZOOM_MIN} onClick={() => setZoom((z) => Math.max(ZOOM_MIN, z - 10))} className="size-10 disabled:opacity-40">
          <Minus size={20} aria-hidden />
        </IconButton>
        <span aria-live="polite" className="min-w-11 text-center text-sm font-extrabold text-body">{`${zoom}%`}</span>
        <IconButton label="Zoom in" disabled={zoom >= ZOOM_MAX} onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z + 10))} className="size-10 disabled:opacity-40">
          <Plus size={20} aria-hidden />
        </IconButton>
        <IconButton label="Next page" disabled={idx >= sections.length - 1} onClick={() => setIdx((i) => Math.min(sections.length - 1, i + 1))} className="size-10 disabled:opacity-40">
          <ChevronRight size={20} aria-hidden />
        </IconButton>
      </div>
    </section>
  );
}

export function NotesScreen() {
  const { studySetId } = useParams<{ studySetId: string }>();
  const [tab, setTab] = useState<Tab>('summary');
  const { data, loading, error, reload } = useQuery(['notes', studySetId], (c) => loadNotes(c, studySetId), { demo: demoPage, enabled: !!studySetId });

  if (loading) return <LoadingState label="Loading notes" />;
  if (error || !data) return <ErrorState message={error ?? 'These notes could not be loaded.'} onRetry={reload} />;

  const { content, set } = data;
  const sib = data.siblings.filter((s) => s.id !== set.id);
  const deck = sib.find((s) => s.kind === 'flashcards');
  const quiz = sib.find((s) => s.kind === 'quiz');
  const podcast = sib.find((s) => s.kind === 'podcast');
  const tabs = [
    { value: 'summary', label: 'Summary' },
    { value: 'terms', label: `Key terms · ${content.key_terms.length}` },
    { value: 'sections', label: `Sections · ${content.sections.length}` },
  ] as const;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <Link href={`/courses/${data.courseId}`} className="text-body hover:text-heading">
              {data.courseName || 'Course'}
            </Link>
            <span aria-hidden className="text-body">
              /
            </span>
            <span aria-current="page" className="text-text">
              Notes
            </span>
          </nav>
          <h1 className="mt-1 text-[30px] leading-[1.15] font-extrabold tracking-[-0.025em] text-heading">{set.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink href={deck ? `/flashcards/${deck.id}` : '/create'} variant="secondary" size="md" className="h-11 px-[18px] text-sm" icon={<Layers size={18} aria-hidden />}>
            Flashcards
          </ButtonLink>
          <ButtonLink href={quiz ? `/quiz/${quiz.id}` : '/create'} variant="secondary" size="md" className="h-11 px-[18px] text-sm" icon={<CircleHelp size={18} aria-hidden />}>
            Quiz me
          </ButtonLink>
          <ButtonLink href="/tutor" size="md" className="h-11 px-[18px] text-sm" icon={<MessageCircle size={18} aria-hidden />}>
            Ask Tutor
          </ButtonLink>
        </div>
      </header>

      <div className="flex flex-wrap items-stretch gap-5">
        <SourcePanel key={set.id} data={data} />

        <section aria-label="Study notes" className="flex min-w-0 flex-[1.3_1_420px] flex-col gap-4">
          <SegmentedControl variant="tabs" label="Notes view" options={tabs} value={tab} onChange={setTab} className="flex-wrap self-start [&>button]:flex-none [&>button]:px-[18px]" />

          {tab === 'summary' && (
            <>
              <Card className="flex flex-col gap-2.5 border-lavender-border bg-surface-soft shadow-none">
                <div className="flex items-center gap-2">
                  <Mascot size={34} />
                  <b className="text-[15px]">In short</b>
                </div>
                <p className="text-[15px] leading-[1.6] text-text-soft">{content.summary}</p>
              </Card>
              {content.key_points.length > 0 && (
                <Card className="flex flex-col gap-2.5">
                  <h2 className="text-h2 text-text">Key points</h2>
                  {content.key_points.map((p) => (
                    <div key={p} className="flex gap-2.5 text-[15px] leading-[1.55] text-text-soft">
                      <span aria-hidden className="mt-2 size-[7px] flex-none rounded-full bg-purple" />
                      {p}
                    </div>
                  ))}
                </Card>
              )}
              {content.key_terms.length > 0 && (
                <>
                  <Terms terms={content.key_terms.slice(0, 3)} />
                  {content.key_terms.length > 3 && (
                    <button type="button" onClick={() => setTab('terms')} className="cursor-pointer self-start text-sm font-bold text-link hover:text-heading">
                      {`See all ${content.key_terms.length} key terms`}
                    </button>
                  )}
                </>
              )}
              {podcast && (
                <Link href={`/notes/${podcast.id}`} className="flex flex-wrap items-center gap-3.5 rounded-card bg-ink-violet px-4 py-3 text-white hover:text-white">
                  <span aria-hidden className="flex size-11 flex-none items-center justify-center rounded-full bg-white text-ink-violet">
                    <Play size={18} fill="currentColor" />
                  </span>
                  <span className="flex min-w-0 flex-[1_1_160px] flex-col">
                    <b className="text-sm">{`Listen: ${podcast.title}`}</b>
                    <span className="text-[12px] font-medium text-on-dark-soft">
                      {podcast.duration_seconds != null ? `Podcast · ${Math.max(1, Math.round(podcast.duration_seconds / 60))} min` : 'Podcast'}
                    </span>
                  </span>
                </Link>
              )}
            </>
          )}

          {tab === 'terms' &&
            (content.key_terms.length > 0 ? <Terms terms={content.key_terms} /> : <p className="text-p text-body">No key terms yet.</p>)}

          {tab === 'sections' &&
            (content.sections.length > 0 ? (
              <div className="flex flex-col gap-3">
                {content.sections.map((s) => (
                  <Card key={s.title} className="flex flex-col gap-1.5 p-[18px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-h2 text-text">{s.title}</h2>
                      {s.page != null && <span className={cx('text-sm font-bold text-link')}>{`Page ${s.page}`}</span>}
                    </div>
                    <p className="text-[15px] leading-[1.6] text-text-soft">{s.body}</p>
                    {s.exam_hint && <p className="text-sm font-bold text-muted">{`Exam tip: ${s.exam_hint}`}</p>}
                  </Card>
                ))}
              </div>
            ) : (
              <p className="text-p text-body">No sections yet.</p>
            ))}
        </section>
      </div>
    </>
  );
}
