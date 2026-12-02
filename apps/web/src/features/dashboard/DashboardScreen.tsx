'use client';

import { getDashboard, getProgress, listCourses, type Dashboard, type StudySetOverview } from '@stoodley/core';
import { Bell, Flame, FileText, Mic, Pencil, Search, Send, SquarePlay, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { ButtonLink, Card, CardHeader, cx, EmptyState, ErrorState, IconLink, Mascot, ProgressBar, RoundCheck, Skeleton } from '@/components';
import { useFirstName } from '@/hooks/use-auth';
import { useQuery } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { demoCourseList } from '@/features/courses/demo';
import { setSessionDone } from '@/features/planner/actions';
import { demoProgress } from '@/features/planner/demo';
import { KINDS } from '@/lib/styles';
import { accent, appNow, dayKey, daysUntil, examWhen, KIND_LABEL, longDate, minutesLabel, studySetHref, timeLabel, weekStart } from '@/features/planner/lib';

import { useUnreadCount } from '@/features/notifications/useUnreadCount';

import { demoDashboard } from './demo';

type Session = Dashboard['today_sessions'][number];
type Exam = Dashboard['upcoming_exams'][number];


/* ---------- header ---------- */

function TopBar({ dateLine, name, streak }: { dateLine: string; name: string; streak: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const unread = useUnreadCount();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/search?q=${encodeURIComponent(term)}` : '/search');
  }

  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-bold text-body">{dateLine}</p>
        <h1 className="text-h1 text-heading">
          Hi {name}, <span className="text-purple">ready to study?</span>
        </h1>
      </div>
      <div className="flex flex-[1_1_360px] flex-wrap items-center justify-end gap-3">
        <form role="search" onSubmit={submit} className="flex h-[46px] max-w-[440px] flex-[1_1_260px] items-center gap-2.5 rounded-full border-[1.5px] border-border bg-white px-[18px] text-sm text-muted focus-within:border-purple">
          <Search size={20} aria-hidden className="flex-none" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search courses, notes, cards"
            placeholder="Search courses, notes, cards…"
            className="min-w-0 flex-1 bg-transparent text-text placeholder:text-muted focus:outline-none"
          />
          <kbd className="ml-auto hidden rounded-lg bg-tile px-2 py-[3px] font-sans text-[12px] font-extrabold text-ink-violet sm:block" aria-hidden>
            ⌘K
          </kbd>
        </form>
        <span className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] border-chip-border bg-white px-3.5 text-sm font-semibold text-heading">
          <Flame size={20} className="text-flame" aria-hidden />
          <b>{streak}-day streak</b>
        </span>
        <IconLink href="/notifications" label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'} className="relative">
          <Bell size={20} aria-hidden />
          {unread > 0 && (
            <span aria-hidden className="absolute -top-1 -right-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-extrabold text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </IconLink>
      </div>
    </header>
  );
}

/* ---------- exams ---------- */

function ExamCard({ exam, today, first }: { exam: Exam; today: string; first: boolean }) {
  const tone = accent(exam.course_color);
  const days = daysUntil(today, exam.starts_at);
  const readiness = Math.max(0, Math.min(100, Math.round(exam.readiness)));
  return (
    <Link
      href={`/courses/${exam.course_id}`}
      aria-label={`${exam.course_name} ${exam.name}, ${days === 0 ? 'today' : `in ${days} days`}, ${readiness}% exam-ready`}
      className={cx('flex flex-col gap-1 rounded-card p-[18px] font-medium hover:brightness-[0.98]', first ? 'bg-ink-violet text-white hover:text-white' : cx(tone.tint, 'hover:text-current'))}>
      <span className="truncate text-[12px] font-extrabold">{`${exam.course_name} · ${exam.name}`.toUpperCase()}</span>
      <span className="text-[40px] leading-[1.05] font-extrabold">
        {days === 0 ? 'Today' : days}
        {days !== 0 && <span className="text-lg"> {days === 1 ? 'day' : 'days'}</span>}
      </span>
      <span className={cx('text-sm', first && 'text-on-dark-soft')}>{examWhen(exam.starts_at, exam.has_time)}</span>
      <span className={cx('mt-2.5 h-1.5 overflow-hidden rounded-md', first ? 'bg-white/20' : 'bg-current/15')}>
        <span className={cx('block h-full rounded-md', first ? 'bg-gold' : tone.solid)} style={{ width: `${readiness}%` }} />
      </span>
      <span className={cx('text-[12px]', first && 'text-on-dark-soft')}>{readiness}% exam-ready</span>
    </Link>
  );
}

/* ---------- today's plan ---------- */

function PlanCard({ sessions, onToggle }: { sessions: Session[]; onToggle: (s: Session, done: boolean) => void }) {
  const done = sessions.filter((s) => s.done).length;
  const left = sessions.filter((s) => !s.done).reduce((n, s) => n + s.duration_minutes, 0);
  return (
    <Card as="section" aria-label="Today's study plan">
      <CardHeader
        title={
          <>
            Today&apos;s study plan
            <span className="mt-0.5 block text-sm font-medium text-body">
              {sessions.length > 0 ? `${done} of ${sessions.length} done · ${left} min left · built around your exams` : 'Nothing planned for today'}
            </span>
          </>
        }
        action={
          <Link href="/planner" className="text-[14px]">
            Open planner
          </Link>
        }
      />
      {sessions.length === 0 ? (
        <p className="mt-3 border-t border-divider pt-4 text-p text-text-soft">
          Your plan is empty today. <Link href="/planner">Open the planner</Link> to add or re-plan sessions.
        </p>
      ) : (
        <ul className="mt-3">
          {sessions.map((s) => {
            const href = studySetHref(s.kind, s.study_set_id);
            const label = `${KIND_LABEL[s.kind]} · ${s.title}${!s.done && (s.kind === 'quiz' || s.kind === 'written_test' || s.kind === 'lesson') ? ` · ${s.duration_minutes} min` : ''}`;
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3.5 border-t border-divider py-3.5 first:border-t">
                <RoundCheck checked={s.done} onChange={(next) => onToggle(s, next)} label={`${s.done ? 'Mark not done' : 'Mark done'}: ${label}`} />
                {timeLabel(s.start_time) && <span className="w-[72px] flex-none text-sm font-extrabold text-body">{timeLabel(s.start_time)}</span>}
                <span className={cx('min-w-[200px] flex-1 text-p', s.done ? 'text-muted line-through' : 'font-bold text-text')}>{label}</span>
                {s.course_name && <span className={cx('inline-flex h-[30px] items-center whitespace-nowrap rounded-full px-3.5 text-sm font-semibold', accent(s.course_color).tint)}>{s.course_name}</span>}
                {!s.done && href && (
                  <ButtonLink href={href} size="sm" className="h-[38px] px-4 text-sm">
                    Start
                  </ButtonLink>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* ---------- continue ---------- */

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function continueInfo(s: StudySetOverview): { sub: string; value: number } {
  const done = s.progress_count ?? 0;
  const total = s.item_count ?? 0;
  const ratio = (a: number, b: number) => (b > 0 ? Math.max(0, Math.min(1, a / b)) : 0);
  switch (s.kind) {
    case 'flashcards':
      return { sub: `${s.course_name} · ${done} of ${total} cards`, value: ratio(done, total) };
    case 'lesson':
      return { sub: `${s.course_name} lesson · part ${done} of ${total}`, value: ratio(done, total) };
    case 'podcast':
      return s.duration_seconds ? { sub: `${s.course_name} · ${clock(done)} of ${clock(s.duration_seconds)}`, value: ratio(done, s.duration_seconds) } : { sub: `${s.course_name} · Podcast`, value: 0 };
    case 'quiz':
    case 'written_test':
      return { sub: `${s.course_name} · ${done} of ${total} questions`, value: ratio(done, total) };
    default:
      return { sub: `${s.course_name} · ${KIND_LABEL[s.kind]}`, value: ratio(done, total) };
  }
}

function ContinueSection({ items }: { items: StudySetOverview[] }) {
  return (
    <section className="flex flex-col gap-3.5" aria-label="Continue where you left off">
      <CardHeader title="Continue where you left off" action={<Link href="/library" className="text-[14px]">View library</Link>} />
      {items.length === 0 ? (
        <EmptyState title="Nothing to pick up yet" body="Study sets you open will show up here so you can jump straight back in." action={<ButtonLink href="/create">Create study material</ButtonLink>} />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4">
          {items.slice(0, 3).map((s) => {
            const t = KINDS[s.kind];
            const info = continueInfo(s);
            const Icon = t.icon;
            return (
              <Link key={s.id} href={studySetHref(s.kind, s.id) ?? '/library'} className="flex flex-col gap-2.5 rounded-panel border border-card-border bg-white p-4 font-medium text-text hover:bg-surface-soft hover:text-text">
                <span className={cx('flex size-11 flex-none items-center justify-center rounded-tile', t.tile)}>
                  <Icon size={20} aria-hidden />
                </span>
                <b className="text-p font-bold">{s.title}</b>
                <span className="text-sm text-body">{info.sub}</span>
                <ProgressBar value={info.value} label={`${s.title} progress`} fillClass={t.fill} className="flex-none" />
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ---------- side column ---------- */

const QUICK: { label: string; href: string; icon: LucideIcon; tile: string }[] = [
  { label: 'Upload PDF', href: '/create', icon: FileText, tile: 'bg-pink-bg text-pink-fg' },
  { label: 'Record lecture', href: '/lectures', icon: Mic, tile: 'bg-danger-soft text-danger' },
  { label: 'YouTube link', href: '/create', icon: SquarePlay, tile: 'bg-blue-bg text-blue-fg' },
  { label: 'Add notes', href: '/create', icon: Pencil, tile: 'bg-amber-bg text-amber-fg' },
];

function QuickCreate() {
  return (
    <Card as="section" aria-label="Quick create" className="flex flex-col gap-3.5">
      <h2 className="text-h2 text-text">Quick create</h2>
      <div className="grid grid-cols-2 gap-2.5">
        {QUICK.map(({ label, href, icon: Icon, tile }) => (
          <Link key={label} href={href} className="flex flex-col items-start gap-2.5 rounded-[20px] border border-card-border bg-white p-3.5 text-left text-[14px] font-bold text-text hover:bg-surface-soft hover:text-heading">
            <span className={cx('flex size-[38px] items-center justify-center rounded-xl', tile)}>
              <Icon size={20} aria-hidden />
            </span>
            {label}
          </Link>
        ))}
      </div>
    </Card>
  );
}

function TutorCard({ courseCount }: { courseCount: number | null }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/tutor?q=${encodeURIComponent(term)}` : '/tutor');
  }
  return (
    <section aria-label="AI Tutor" className="flex flex-col gap-3 rounded-card border border-sidebar-border bg-tile p-5">
      <div className="flex items-center gap-3">
        <Mascot size={56} className="flex-none" />
        <div className="min-w-0">
          <b className="block text-base text-heading">Stuck on something?</b>
          <span className="text-sm text-body">{courseCount ? `Your tutor knows all ${courseCount} courses.` : 'Ask your tutor anything.'}</span>
        </div>
      </div>
      <form onSubmit={submit} className="flex h-[50px] items-center gap-2 rounded-full border-[1.5px] border-border bg-white py-0 pr-1.5 pl-[18px] focus-within:border-purple">
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Ask the AI Tutor" placeholder="Ask the AI Tutor…" className="min-w-0 flex-1 bg-transparent text-[14px] text-text placeholder:text-muted focus:outline-none" />
        <button type="submit" aria-label="Send" title="Send" className="flex size-[38px] flex-none cursor-pointer items-center justify-center rounded-full bg-ink-violet text-white transition-colors hover:bg-heading">
          <Send size={17} aria-hidden />
        </button>
      </form>
      <div className="flex flex-wrap gap-2">
        {['Explain the chain rule', 'Quiz me on Krebs'].map((t) => (
          <Link key={t} href={`/tutor?q=${encodeURIComponent(t)}`} className="inline-flex h-8 items-center rounded-full border-[1.5px] border-chip-border bg-white px-3.5 text-sm font-semibold text-heading hover:bg-surface-soft hover:text-heading">
            {t}
          </Link>
        ))}
      </div>
    </section>
  );
}

const WEEK_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const CHART_H = 90;

function WeekCard({ goal, todayIndex, minutesByIndex }: { goal: number; todayIndex: number; minutesByIndex: number[] }) {
  const total = minutesByIndex.reduce((a, b) => a + b, 0);
  const max = Math.max(...minutesByIndex, 1);
  const scale = Math.min(1, (CHART_H - 22) / max);
  return (
    <Card as="section" aria-label="This week" className="flex flex-col gap-3">
      <CardHeader title="This week" action={<Link href="/planner" className="text-[14px]">Progress</Link>} />
      <div className="flex items-end gap-2" style={{ height: CHART_H }} role="img" aria-label={`Minutes studied each day this week: ${minutesByIndex.map((m, i) => `${WEEK_LABELS[i]} ${m}`).join(', ')}`}>
        {WEEK_LABELS.map((l, i) => {
          const m = minutesByIndex[i] ?? 0;
          const tone = m > 0 ? (i === todayIndex ? 'bg-ink-violet' : 'bg-purple') : 'bg-border';
          return (
            <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1.5">
              <div className={cx('w-full rounded-lg', tone)} style={{ height: Math.max(6, Math.round(m * scale)) }} />
              <span className={cx('text-sm font-bold', i === todayIndex ? 'text-text' : 'text-body')}>{l}</span>
            </div>
          );
        })}
      </div>
      <p className="text-sm text-body">{`${minutesLabel(total)} studied · goal ${goal} min / day`}</p>
    </Card>
  );
}

/* ---------- screen ---------- */

function DashboardSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-16 w-full max-w-xl" />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[156px] rounded-card" />
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <Skeleton className="h-96 min-w-0 flex-[999_1_520px] rounded-card" />
        <Skeleton className="h-96 min-w-0 flex-[1_1_300px] rounded-card" />
      </div>
    </div>
  );
}

export function DashboardScreen() {
  const first = useFirstName();
  const dash = useQuery(['dashboard'], (c) => getDashboard(c), { demo: demoDashboard });
  const todayDate = appNow();
  const sinceMonday = (todayDate.getDay() + 6) % 7;
  const week = useQuery(['progress', 'week', sinceMonday + 1], (c) => getProgress(c, { days: sinceMonday + 1 }), { demo: () => demoProgress(sinceMonday + 1) });
  const courses = useQuery(['courses', 'dashboard'], (c) => listCourses(c), { demo: demoCourseList });

  async function toggle(s: Session, done: boolean) {
    const cur = dash.data;
    if (!cur) return;
    dash.setData({ ...cur, today_sessions: cur.today_sessions.map((x) => (x.id === s.id ? { ...x, done } : x)) });
    try {
      await setSessionDone(client, s.id, done);
    } catch {
      dash.setData(cur);
    }
  }

  if (dash.loading) return <DashboardSkeleton />;
  if (dash.error || !dash.data) return <ErrorState message={dash.error ?? 'Could not load your dashboard.'} onRetry={dash.reload} />;

  const d = dash.data;
  const byDay = new Map(week.data?.daily.map((x) => [x.day, x.minutes]));
  const monday = weekStart(todayDate);
  const minutesByIndex = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    return byDay.get(dayKey(day)) ?? 0;
  });
  const courseCount = courses.data ? courses.data.filter((c) => !c.is_archived).length : null;

  return (
    <>
      <TopBar dateLine={longDate(d.today)} name={d.full_name?.trim().split(/\s+/)[0] || first} streak={d.current_streak} />
      {d.upcoming_exams.length > 0 && (
        <section aria-label="Upcoming exams" className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4">
          {d.upcoming_exams.slice(0, 4).map((e, i) => (
            <ExamCard key={e.id} exam={e} today={d.today} first={i === 0} />
          ))}
        </section>
      )}
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-6">
          <PlanCard sessions={d.today_sessions} onToggle={toggle} />
          <ContinueSection items={d.continue} />
        </div>
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-6">
          <QuickCreate />
          <TutorCard courseCount={courseCount} />
          <WeekCard goal={d.daily_goal_minutes} todayIndex={sinceMonday} minutesByIndex={minutesByIndex} />
        </div>
      </div>
    </>
  );
}
