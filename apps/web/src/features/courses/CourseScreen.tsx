'use client';

import { getCourse, getProgress, listMaterials, listStudySets } from '@stoodley/core';
import type { DbStudySetKind, Material, StudySetOverview } from '@stoodley/core';
import { CircleHelp, GraduationCap, Headphones, Layers, Lightbulb, List, Mic, MoreHorizontal, Pencil, Plus, ScanLine, CirclePlay } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { Card, CardHeader, Chip, ErrorState, IconButton, LoadingState, Mascot, ProgressBar, courseSwatch, cx } from '@/components';
import { useQuery } from '@/hooks/use-query';

import { demoCourseDetail, demoCourseProgress, demoMaterials, demoStudySets } from './demo';
import { clock, daysUntil, formatExamDate, formatTime, hoursPart, relativeDate, unit } from './format';

const PAGE_SIZE = 6;

type Tab = 'overview' | 'materials' | 'sets' | 'progress' | 'exams';
type Filter = 'all' | 'pdf' | 'slides' | 'audio' | 'video';

const FILTERS: { key: Filter; label: string; kinds: Material['kind'][] }[] = [
  { key: 'all', label: 'All', kinds: [] },
  { key: 'pdf', label: 'PDFs', kinds: ['pdf', 'doc', 'text'] },
  { key: 'slides', label: 'Slides', kinds: ['slides'] },
  { key: 'audio', label: 'Audio', kinds: ['audio', 'recording'] },
  { key: 'video', label: 'Video', kinds: ['video'] },
];

function Badge({ kind }: { kind: Material['kind'] }) {
  const box = 'inline-flex size-9 flex-none items-center justify-center rounded-[10px] text-[10px] font-extrabold';
  switch (kind) {
    case 'pdf':
    case 'doc':
    case 'text':
      return <span aria-hidden className={cx(box, 'bg-pink-bg text-pink-fg')}>{kind === 'pdf' ? 'PDF' : kind === 'doc' ? 'DOC' : 'TXT'}</span>;
    case 'slides':
      return <span aria-hidden className={cx(box, 'bg-coral-bg text-coral-fg')}>PPT</span>;
    case 'audio':
    case 'recording':
      return <span aria-hidden className={cx(box, 'bg-danger-soft text-danger')}><Mic size={18} /></span>;
    case 'video':
      return <span aria-hidden className={cx(box, 'bg-blue-bg text-blue-fg')}><CirclePlay size={18} /></span>;
    default:
      return <span aria-hidden className={cx(box, 'bg-amber-bg text-amber-fg')}><ScanLine size={18} /></span>;
  }
}

function typeLabel(m: Material): string {
  switch (m.kind) {
    case 'pdf':
    case 'doc':
      return m.page_count ? `${m.page_count} pages` : 'Document';
    case 'slides':
      return m.page_count ? `${m.page_count} slides` : 'Slides';
    case 'audio':
    case 'recording':
      return m.duration_seconds ? `${Math.max(1, Math.round(m.duration_seconds / 60))} min` : 'Audio';
    case 'video':
      return m.duration_seconds ? `Video · ${clock(m.duration_seconds)}` : 'Video';
    case 'image':
      return 'Photo scan';
    default:
      return 'Text note';
  }
}

function Status({ m }: { m: Material }) {
  const pill = 'rounded-full px-2.5 py-1 text-[12px] font-extrabold whitespace-nowrap';
  if (m.status === 'ready') return <span className={cx(pill, 'bg-green-bg text-green-deep')}>Ready</span>;
  if (m.status === 'failed') return <span className={cx(pill, 'bg-danger-soft text-danger')}>Failed</span>;
  const pct = Math.round(m.progress ?? 0);
  return (
    <div className="flex w-[130px] items-center gap-2.5">
      <ProgressBar value={pct / 100} label={`Processing ${m.title}`} fillClass="bg-arrow" />
      <span className="text-sm font-extrabold text-body">{pct}%</span>
    </div>
  );
}

const td = 'border-b border-divider p-3 align-middle';

function MaterialsCard({ materials }: { materials: Material[] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE_SIZE);
  const kinds = FILTERS.find((f) => f.key === filter)!.kinds;
  const rows = filter === 'all' ? materials : materials.filter((m) => kinds.includes(m.kind));
  return (
    <Card className="p-2 pb-1">
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 pt-3 pb-1">
        <h2 className="text-h2 text-text">Materials</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter materials">
          {FILTERS.map((f) => (
            <Chip key={f.key} selected={filter === f.key} onClick={() => { setFilter(f.key); setShown(PAGE_SIZE); }}>{f.label}</Chip>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="px-3 py-6 text-center text-sm text-body">{materials.length === 0 ? 'No materials yet. Add a PDF, slides, a recording or a link to get started.' : 'No materials of this type yet.'}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-[14px]">
            <thead>
              <tr>
                {['Name', 'Type', 'Added', 'Status'].map((h) => (
                  <th key={h} scope="col" className="border-b border-divider px-3 py-2.5 text-left text-lbl tracking-[0.05em] text-body uppercase">{h}</th>
                ))}
                <th scope="col" className="border-b border-divider px-3 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, shown).map((m) => {
                const playable = m.kind === 'audio' || m.kind === 'recording' || m.kind === 'video';
                return (
                  <tr key={m.id}>
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <Badge kind={m.kind} />
                        {playable ? (
                          <Link href={`/lectures/${m.id}`} className="font-bold text-text hover:text-heading">{m.title}</Link>
                        ) : (
                          <b className="font-bold">{m.title}</b>
                        )}
                      </div>
                    </td>
                    <td className={cx(td, 'text-sm text-body')}>{typeLabel(m)}</td>
                    <td className={cx(td, 'text-sm text-body')}>{relativeDate(m.recorded_at ?? m.created_at)}</td>
                    <td className={td}><Status m={m} /></td>
                    <td className={td}>
                      <IconButton label={`More actions for ${m.title}`} className="size-8 border-0">
                        <MoreHorizontal size={16} aria-hidden />
                      </IconButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > shown && (
        <div className="flex justify-center py-3">
          <button type="button" onClick={() => setShown((n) => n + PAGE_SIZE)} className="cursor-pointer text-[14px] font-bold text-link hover:text-heading">
            Show more ({rows.length - shown} left)
          </button>
        </div>
      )}
    </Card>
  );
}

interface TileDef { kind: DbStudySetKind; label: string; icon: LucideIcon; color: string }
const TILES: TileDef[] = [
  { kind: 'flashcards', label: 'Flashcards', icon: Layers, color: 'text-pink-fg' },
  { kind: 'quiz', label: 'Quizzes', icon: CircleHelp, color: 'text-blue-fg' },
  { kind: 'notes', label: 'Notes', icon: List, color: 'text-violet-fg' },
  { kind: 'written_test', label: 'Written tests', icon: Pencil, color: 'text-coral-fg' },
  { kind: 'podcast', label: 'Podcasts', icon: Headphones, color: 'text-green-fg' },
  { kind: 'lesson', label: 'Lessons', icon: GraduationCap, color: 'text-amber-fg' },
];

function avg(sets: StudySetOverview[]): string {
  const v = sets.map((s) => s.best_score_percent).filter((x): x is number => x != null);
  return v.length ? ` · avg ${Math.round(v.reduce((a, b) => a + b, 0) / v.length)}%` : '';
}

function tileInfo(kind: DbStudySetKind, sets: StudySetOverview[]): { line: string; href: string } {
  const n = sets.length;
  const first = sets[0];
  const href = (base: string) => (first ? `${base}/${first.id}` : '/create');
  switch (kind) {
    case 'flashcards':
      return { line: n ? `${n} ${n === 1 ? 'deck' : 'decks'} · ${sets.reduce((a, s) => a + s.item_count, 0)} cards` : 'None yet', href: href('/flashcards') };
    case 'quiz':
    case 'written_test':
      return { line: n ? `${n}${avg(sets)}` : 'None yet', href: href('/quiz') };
    case 'notes':
      return { line: n ? `${n} ${n === 1 ? 'doc' : 'docs'}` : 'None yet', href: href('/notes') };
    case 'podcast':
      return { line: n ? `${n} ${n === 1 ? 'episode' : 'episodes'}` : 'None yet', href: '/library' };
    default: {
      const done = sets.reduce((a, s) => a + (s.progress_count ?? 0), 0);
      const total = sets.reduce((a, s) => a + s.item_count, 0);
      return { line: n ? `${n} · ${done} of ${total} done` : 'None yet', href: '/tutor' };
    }
  }
}

function StudySetsCard({ sets }: { sets: StudySetOverview[] }) {
  return (
    <Card className="flex flex-col gap-3.5">
      <CardHeader title="Study sets" action={<Link href="/create" className="text-[14px]">Generate</Link>} />
      <div className="grid grid-cols-2 gap-2.5">
        {TILES.map((t) => {
          const info = tileInfo(t.kind, sets.filter((s) => s.kind === t.kind));
          const Icon = t.icon;
          return (
            <Link key={t.kind} href={info.href} className="flex flex-col gap-1.5 rounded-[20px] border border-card-border bg-white p-3.5 font-medium text-text transition-colors hover:bg-surface-soft hover:text-heading">
              <span className={t.color}><Icon size={20} aria-hidden /></span>
              <b className="font-bold">{t.label}</b>
              <span className="text-sm text-body">{info.line}</span>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

function TopicCard({ topics }: { topics: { topic_id: string; name: string; mastery: number }[] }) {
  const lowest = [...topics].sort((a, b) => a.mastery - b.mastery)[0];
  return (
    <Card className="flex flex-col gap-3.5">
      <h2 className="text-h2 text-text">Topic mastery</h2>
      {topics.length === 0 ? (
        <p className="text-sm text-body">Topics appear here once your materials have been processed.</p>
      ) : (
        topics.map((t) => {
          const v = unit(t.mastery);
          return (
            <div key={t.topic_id} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-3 text-sm font-bold text-text">
                <span>{t.name}</span>
                <span>{Math.round(v * 100)}%</span>
              </div>
              <ProgressBar value={v} label={`${t.name} mastery`} className="w-full flex-none" fillClass={v >= 0.8 ? 'bg-success' : v >= 0.5 ? 'bg-arrow' : 'bg-flame'} />
            </div>
          );
        })
      )}
      {lowest && unit(lowest.mastery) < 0.8 && (
        <div className="flex gap-2.5 rounded-tile bg-amber-bg/40 p-3 text-[13px] font-semibold text-warn-text">
          <span className="flex-none text-amber-fg"><Lightbulb size={20} aria-hidden /></span>
          <p>{`Focus on ${lowest.name}: try the 10-minute podcast + 15 flashcards.`}</p>
        </div>
      )}
    </Card>
  );
}

const TABS: { key: Tab; label: (c: { materials: number; sets: number }) => string }[] = [
  { key: 'overview', label: () => 'Overview' },
  { key: 'materials', label: (c) => `Materials · ${c.materials}` },
  { key: 'sets', label: (c) => `Study sets · ${c.sets}` },
  { key: 'progress', label: () => 'Progress' },
  { key: 'exams', label: () => 'Exams' },
];

export function CourseScreen() {
  const { courseId } = useParams<{ courseId: string }>();
  const [tab, setTab] = useState<Tab>('overview');
  const course = useQuery(['course', courseId], (c) => getCourse(c, courseId), { demo: () => demoCourseDetail(courseId) });
  const materials = useQuery(['course', courseId, 'materials'], (c) => listMaterials(c, courseId), { demo: demoMaterials });
  const sets = useQuery(['course', courseId, 'sets'], (c) => listStudySets(c, { course_id: courseId }), { demo: demoStudySets });
  const progress = useQuery(['course', courseId, 'progress'], (c) => getProgress(c, { course_id: courseId }), { demo: demoCourseProgress });

  if (course.loading) return <LoadingState label="Loading course" />;
  if (course.error || !course.data) return <ErrorState message={course.error ?? 'Course not found.'} onRetry={course.reload} />;

  const c = course.data;
  const exam = c.next_exam_at ? { name: c.next_exam_name ?? 'Exam', at: c.next_exam_at, hasTime: c.next_exam_has_time ?? false } : null;
  const days = exam ? Math.max(0, daysUntil(exam.at)) : null;
  const kicker = [c.code, c.instructor, c.term].filter(Boolean).join(' · ');
  const counts = { materials: materials.data?.length ?? c.material_count, sets: sets.data?.length ?? c.study_set_count };

  const materialsEl = materials.error ? (
    <ErrorState message={materials.error} onRetry={materials.reload} />
  ) : materials.data ? (
    <MaterialsCard materials={materials.data} />
  ) : (
    <Card><LoadingState label="Loading materials" /></Card>
  );
  const setsEl = sets.error ? <ErrorState message={sets.error} onRetry={sets.reload} /> : <StudySetsCard sets={sets.data ?? []} />;
  const topicEl = progress.error ? <ErrorState message={progress.error} onRetry={progress.reload} /> : <TopicCard topics={progress.data?.topic_mastery ?? []} />;
  const examsEl = (
    <Card className="flex flex-col gap-3.5">
      <h2 className="text-h2 text-text">Exams</h2>
      {c.exams.length === 0 ? (
        <p className="text-sm text-body">No exams added for this course yet.</p>
      ) : (
        <ul className="flex flex-col">
          {c.exams.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-divider py-3 last:border-0">
              <span className="font-bold text-text">{e.name}</span>
              <span className="text-sm text-body">
                {formatExamDate(e.starts_at)}{e.has_time ? ` · ${formatTime(e.starts_at)}` : ''}{e.score_percent != null ? ` · ${Math.round(e.score_percent)}%` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm font-bold">
        <Link href="/courses" className="text-body hover:text-heading">Courses</Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="text-text">{c.name}</span>
      </nav>

      <section aria-label={c.name} className={cx('relative flex flex-wrap items-center gap-6 overflow-hidden rounded-[32px] p-7', courseSwatch[c.color] ?? 'bg-violet-fg')}>
        <div className="flex min-w-0 flex-[999_1_360px] flex-col gap-2 text-white">
          {kicker && <p className="text-sm font-bold text-teal-bg">{kicker}</p>}
          <h1 className="text-[38px] leading-[1.15] font-extrabold tracking-[-0.025em] text-white">{c.name}</h1>
          {exam && (
            <p className="text-[15px] font-semibold">
              {exam.name} · {formatExamDate(exam.at)}{exam.hasTime ? ` · ${formatTime(exam.at)}` : ''}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <Link href="/tutor" className="inline-flex h-[46px] items-center gap-2 rounded-full bg-white pr-[18px] pl-1.5 text-[15px] font-bold whitespace-nowrap text-heading hover:bg-surface-soft hover:text-heading">
              <span className="flex size-9 items-center justify-center rounded-full bg-tile"><Mascot size={30} /></span>
              Ask Tutor
            </Link>
            <Link href="/create" className="inline-flex h-[46px] items-center gap-2 rounded-full bg-white/[.16] px-5 text-[15px] font-bold whitespace-nowrap text-white hover:bg-white/25 hover:text-white">
              <Plus size={20} aria-hidden />
              Add material
            </Link>
            <Link href={`/courses/${c.id}/edit`}className="inline-flex h-[46px] items-center gap-2 rounded-full bg-white/[.16] px-5 text-[15px] font-bold whitespace-nowrap text-white transition-colors hover:bg-white/25 hover:text-white">
              <Pencil size={20} aria-hidden />
              Edit course
            </Link>
          </div>
        </div>
        <div className="flex flex-[1_1_320px] gap-2.5">
          {[
            { n: days === null ? '–' : String(days), l: 'DAYS' },
            { n: exam ? String(hoursPart(exam.at)).padStart(2, '0') : '–', l: 'HOURS' },
            { n: `${Math.round(unit(c.mastery) * 100)}%`, l: 'MASTERY' },
          ].map((s) => (
            <div key={s.l} className="flex-[1_1_90px] rounded-[18px] bg-white/[.16] px-2 py-3 text-center text-white">
              <div className="text-[30px] leading-none font-extrabold">{s.n}</div>
              <div className="mt-1 text-[11px] font-extrabold text-teal-bg">{s.l}</div>
            </div>
          ))}
        </div>
      </section>

      <nav aria-label="Course sections" className="flex gap-1 overflow-x-auto border-b-[1.5px] border-chip-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-current={tab === t.key ? 'page' : undefined}
            onClick={() => setTab(t.key)}
            className={cx(
              '-mb-[1.5px] cursor-pointer border-b-[3px] px-4 py-3 text-[14px] font-bold whitespace-nowrap transition-colors',
              tab === t.key ? 'border-ink-violet text-ink-violet' : 'border-transparent text-body hover:text-heading',
            )}>
            {t.label(counts)}
          </button>
        ))}
      </nav>

      {tab === 'overview' && (
        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-6">
            {materialsEl}
          </div>
          <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-6">
            {setsEl}
            {topicEl}
          </div>
        </div>
      )}
      {tab === 'materials' && materialsEl}
      {tab === 'sets' && setsEl}
      {tab === 'progress' && <div className="max-w-xl">{topicEl}</div>}
      {tab === 'exams' && <div className="max-w-xl">{examsEl}</div>}
    </div>
  );
}
