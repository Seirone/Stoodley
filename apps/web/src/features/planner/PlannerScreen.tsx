'use client';

import { getPlannerRange, getProgress, getStudyPlan, listCourses, type CourseOverview, type Exam, type PlannerRange, type Progress, type StudyPlan, type StudySession } from '@stoodley/core';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { Button, Card, cx, ErrorState, IconButton, Mascot, ProgressBar, RoundCheck, Skeleton } from '@/components';
import { useAuth } from '@/hooks/use-auth';
import { invalidateQueries, useQuery } from '@/hooks/use-query';
import { useMutation } from '@/hooks/use-mutation';
import { client } from '@/lib/client';
import { demoCourseList } from '@/features/courses/demo';

import { replan, setSessionDone } from './actions';
import { demoPlannerRange, demoProgress, demoStudyPlan } from './demo';
import { accent, addDays, appNow, dayKey, hoursLabel, monthLong, monthShort, parseDay, studySetHref, timeLabel, unitValue, weekdayLong, weekdayShort, weekStart } from './lib';

type Mode = 'week' | 'month';

/** "Calculus I" -> "Calc", "Intro to Psychology" -> "Psyc", "Biology 101" -> "Biology". */
function shortCourse(name: string): string {
  const word = name.replace(/^(intro(duction)? to|world|general)\s+/i, '').split(/\s+/)[0] ?? name;
  return word.length > 7 ? word.slice(0, 4) : word;
}

const examDay = (e: Exam) => dayKey(new Date(e.starts_at));

/* ---------- week / month cards ---------- */

function SessionBlock({ s, course, today, onToggle }: { s: StudySession; course: CourseOverview | undefined; today: boolean; onToggle: (s: StudySession, done: boolean) => void }) {
  const href = studySetHref(s.kind, s.study_set_id);
  const upNext = today && !s.done && s.kind === 'written_test';
  const time = timeLabel(s.start_time).replace(':00', '');
  const meta = `${course ? shortCourse(course.name) : 'Study'} · ${s.duration_minutes}m${time ? ` · ${time}` : ''}`;
  const body = (
    <>
      <b className={cx('block pr-6 text-sm leading-[1.25] font-bold', s.done && 'line-through')}>{s.title}</b>
      <span className={cx('text-[12px]', s.done && 'line-through')}>{meta}</span>
    </>
  );
  return (
    <div className={cx('relative flex flex-col gap-0.5 rounded-[14px] p-2.5 text-[12px] font-medium', accent(course?.color).tint, upNext && 'ring-2 ring-ink-violet')}>
      <div className={cx(s.done && 'opacity-60')}>
        {href ? (
          <Link href={href} className="block font-medium text-current hover:text-current" aria-label={`Open ${s.title}`}>
            {body}
          </Link>
        ) : (
          body
        )}
      </div>
      <div className="absolute top-2 right-2 scale-[0.7]">
        <RoundCheck checked={s.done} onChange={(next) => onToggle(s, next)} label={`${s.done ? 'Mark not done' : 'Mark done'}: ${s.title}`} />
      </div>
    </div>
  );
}

function ExamBlock({ exam, course }: { exam: Exam; course: CourseOverview | undefined }) {
  const time = exam.has_time ? timeLabel(new Date(exam.starts_at).toTimeString().slice(0, 8)) : '';
  return (
    <div className={cx('flex flex-col gap-0.5 rounded-[14px] border-2 border-dashed border-current p-2.5 text-[12px] font-medium', accent(course?.color).tint)}>
      <b className="text-sm font-bold">{`${course ? shortCourse(course.name) : 'Exam'} · ${exam.name}`}</b>
      <span>{time ? `Exam · ${time}` : 'Exam day'}</span>
    </div>
  );
}

function WeekCard({ days, sessions, exams, courses, rest, todayKey, onToggle }: { days: Date[]; sessions: StudySession[]; exams: Exam[]; courses: Map<string, CourseOverview>; rest: Set<string>; todayKey: string; onToggle: (s: StudySession, done: boolean) => void }) {
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[820px] grid-cols-[repeat(7,minmax(110px,1fr))] gap-2.5">
        {days.map((d) => {
          const key = dayKey(d);
          const isToday = key === todayKey;
          const list = sessions.filter((s) => s.day === key);
          const dayExams = exams.filter((e) => examDay(e) === key);
          return (
            <div key={key} className="flex min-h-[250px] flex-col gap-2">
              <div className={cx('flex flex-col items-center gap-0.5 rounded-tile py-2', isToday ? 'bg-ink-violet text-on-dark-soft' : 'text-body')} aria-current={isToday ? 'date' : undefined}>
                <span className="text-[12px] font-extrabold uppercase">{weekdayShort(d)}</span>
                <b className={cx('text-xl', isToday ? 'text-white' : 'text-text')}>{d.getDate()}</b>
              </div>
              {dayExams.map((e) => (
                <ExamBlock key={e.id} exam={e} course={courses.get(e.course_id)} />
              ))}
              {list.map((s) => (
                <SessionBlock key={s.id} s={s} course={courses.get(s.course_id)} today={isToday} onToggle={onToggle} />
              ))}
              {list.length === 0 && dayExams.length === 0 && rest.has(key) && (
                <div className="flex flex-col gap-0.5 rounded-[14px] bg-tile p-2.5 text-[12px] font-medium text-ink-violet">
                  <b className="text-sm font-bold">Rest day</b>
                  <span>Light review only</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MonthCard({ cursor, sessions, exams, courses, todayKey, onPickDay }: { cursor: Date; sessions: StudySession[]; exams: Exam[]; courses: Map<string, CourseOverview>; todayKey: string; onPickDay: (d: Date) => void }) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = weekStart(first);
  const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const total = Math.ceil(((last.getTime() - start.getTime()) / 86_400_000 + 1) / 7) * 7;
  const cells = Array.from({ length: total }, (_, i) => addDays(start, i));
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[700px] grid-cols-7 gap-2">
        {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((l) => (
          <div key={l} className="pb-1 text-center text-[12px] font-extrabold text-body">
            {l}
          </div>
        ))}
        {cells.map((d) => {
          const key = dayKey(d);
          const outside = d.getMonth() !== cursor.getMonth();
          const list = sessions.filter((s) => s.day === key);
          const dayExams = exams.filter((e) => examDay(e) === key);
          const isToday = key === todayKey;
          return (
            <div key={key} className={cx('flex min-h-[104px] flex-col gap-1 rounded-2xl border p-1.5', isToday ? 'border-ink-violet' : 'border-card-border', outside && 'opacity-50')}>
              <button
                type="button"
                onClick={() => onPickDay(d)}
                aria-label={`Open the week of ${weekdayLong(d)}, ${monthShort(d.getMonth())} ${d.getDate()}`}
                className={cx('flex size-7 cursor-pointer items-center justify-center self-start rounded-full text-sm font-extrabold', isToday ? 'bg-ink-violet text-white' : 'text-text hover:bg-tile')}>
                {d.getDate()}
              </button>
              {dayExams.map((e) => (
                <span key={e.id} className={cx('truncate rounded-lg border border-dashed border-current px-1.5 py-0.5 text-[11px] font-bold', accent(courses.get(e.course_id)?.color).tint)}>
                  {`Exam · ${courses.get(e.course_id)?.name ?? e.name}`}
                </span>
              ))}
              {list.slice(0, 3 - Math.min(dayExams.length, 2)).map((s) => (
                <span key={s.id} className={cx('truncate rounded-lg px-1.5 py-0.5 text-[11px] font-semibold', accent(courses.get(s.course_id)?.color).tint, s.done && 'line-through opacity-60')}>
                  {s.title}
                </span>
              ))}
              {list.length > 3 - Math.min(dayExams.length, 2) && <span className="px-1 text-[11px] font-bold text-body">+{list.length - (3 - Math.min(dayExams.length, 2))} more</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- progress ---------- */

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <Card className="flex flex-col justify-center gap-0.5">
      <div className="text-[28px] leading-[1.15] font-extrabold text-heading">{big}</div>
      <div className="text-sm text-body">{label}</div>
    </Card>
  );
}

const Y = (score: number) => Math.round(130 - (Math.min(100, Math.max(35, score)) - 50) * 2.2);

function ScoreChart({ history, quizAvg, testAvg }: { history: Progress['score_history']; quizAvg: number | null; testAvg: number | null }) {
  const pick = (kind: 'quiz' | 'written_test') => history.filter((h) => h.kind === kind).sort((a, b) => a.finished_at.localeCompare(b.finished_at)).slice(-8);
  const quizzes = pick('quiz');
  const tests = pick('written_test');
  const dates = [...quizzes, ...tests].map((h) => h.finished_at).sort();
  const range = dates.length ? `${monthShort(new Date(dates[0]).getMonth())} – ${monthShort(new Date(dates[dates.length - 1]).getMonth())}` : '';
  const pts = (items: typeof quizzes) => items.map((it, i) => ({ x: items.length === 1 ? 315 : 40 + (i * 550) / (items.length - 1), y: Y(it.score_percent) }));
  const q = pts(quizzes);
  const t = pts(tests);
  const lastQ = quizzes[quizzes.length - 1]?.score_percent ?? quizAvg;
  const lastT = tests[tests.length - 1]?.score_percent ?? testAvg;
  const summary =
    quizzes.length || tests.length
      ? `${quizzes.length ? `Quiz scores went from ${quizzes[0].score_percent}% to ${quizzes[quizzes.length - 1].score_percent}%` : 'No quiz scores yet'}${tests.length ? ` and written test scores from ${tests[0].score_percent}% to ${tests[tests.length - 1].score_percent}%` : ''}`
      : 'No quiz or test scores yet';
  const line = (p: { x: number; y: number }[]) => p.map((v) => `${v.x},${v.y}`).join(' ');
  return (
    <Card className="flex min-w-0 flex-[1.4_1_420px] flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <b className="text-base">Quiz &amp; test scores over time</b>
        <span className="text-sm font-bold text-body">{range}</span>
      </div>
      {quizzes.length + tests.length === 0 ? (
        <p className="py-10 text-center text-p text-body">Finish a quiz or written test and your scores will chart here.</p>
      ) : (
        <svg viewBox="0 0 600 170" width="100%" height={170} role="img" aria-label={summary} className="overflow-visible">
          {[20, 75, 130].map((y) => (
            <line key={y} x1={30} x2={600} y1={y} y2={y} stroke="var(--color-divider)" strokeWidth={1} />
          ))}
          {[
            [100, 24],
            [75, 79],
            [50, 134],
          ].map(([l, y]) => (
            <text key={l} x={0} y={y} fontSize={11} fill="var(--color-body)">
              {l}
            </text>
          ))}
          {t.length > 1 && <polyline points={line(t)} fill="none" stroke="var(--color-flame)" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 8" />}
          {q.length > 1 && <polyline points={line(q)} fill="none" stroke="var(--color-ink-violet)" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />}
          {q.length > 0 && <circle cx={q[q.length - 1].x} cy={q[q.length - 1].y} r={6} fill="var(--color-ink-violet)" />}
          {t.length > 0 && <circle cx={t[t.length - 1].x} cy={t[t.length - 1].y} r={6} fill="var(--color-flame)" />}
        </svg>
      )}
      <div className="flex flex-wrap items-center gap-[18px] text-[12px] font-bold text-body">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-[3px] w-4 rounded-sm bg-ink-violet" />
          {lastQ != null ? `Quizzes ${Math.round(lastQ)}%` : 'Quizzes'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-[3px] w-4 rounded-sm bg-flame" />
          {lastT != null ? `Written tests ${Math.round(lastT)}%` : 'Written tests'}
        </span>
      </div>
    </Card>
  );
}

function MasteryCard({ courses, progress, plan }: { courses: CourseOverview[]; progress: Progress; plan: StudyPlan | null }) {
  const weak = plan?.insights.weakest_topic ?? [...progress.topic_mastery].sort((a, b) => a.mastery - b.mastery)[0] ?? null;
  const day = plan?.insights.weakest_topic?.day;
  return (
    <Card className="flex min-w-0 flex-[1_1_300px] flex-col gap-3">
      <b className="text-base">Mastery by course</b>
      {courses.length === 0 ? (
        <p className="text-sm text-body">Add a course to see your mastery here.</p>
      ) : (
        courses.map((c) => {
          const v = unitValue(c.mastery);
          return (
            <div key={c.id} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-3 text-sm font-bold text-text">
                <span>{c.name}</span>
                <span>{Math.round(v * 100)}%</span>
              </div>
              <ProgressBar value={v} label={`${c.name} mastery`} fillClass={accent(c.color).solid} className="flex-none" />
            </div>
          );
        })
      )}
      <div className="mt-1 flex items-center gap-2.5">
        <Mascot size={44} className="flex-none" />
        <p className="text-sm leading-normal text-body">
          {weak ? (
            <>
              Weakest topic: <b className="text-text">{weak.name}</b>.{day ? ` Added to ${weekdayLong(parseDay(day))}.` : ''}
            </>
          ) : (
            'No weak spots yet. Keep studying and we will flag them here.'
          )}
        </p>
      </div>
    </Card>
  );
}

function sumDaily(p: Progress, from: number, to: number, key: 'minutes' | 'cards') {
  return p.daily.slice(from, to).reduce((a, d) => a + d[key], 0);
}

function ProgressSection({ progress, plan, courses }: { progress: Progress; plan: StudyPlan | null; courses: CourseOverview[] }) {
  const n = progress.daily.length;
  const thisWeek = sumDaily(progress, Math.max(0, n - 7), n, 'minutes');
  const prevDays = n > 7 ? progress.daily.slice(Math.max(0, n - 14), n - 7) : [];
  const prev = prevDays.reduce((a, d) => a + d.minutes, 0);
  const delta = thisWeek - prev;
  const cards = sumDaily(progress, Math.max(0, n - 7), n, 'cards');
  return (
    <>
      <h2 className="mt-1 text-[22px] leading-[1.2] font-extrabold text-heading">Progress</h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <div className="flex items-center gap-3.5 rounded-card border border-ink-violet bg-ink-violet p-5 text-white shadow-card">
          <svg viewBox="0 0 24 24" width={40} height={40} fill="var(--color-gold)" stroke="var(--color-gold)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="flex-none">
            <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
          </svg>
          <div>
            <div className="text-[28px] leading-[1.1] font-extrabold">{progress.current_streak} days</div>
            <div className="text-sm text-on-dark-soft">Study streak · best {progress.best_streak}</div>
          </div>
        </div>
        <Stat big={hoursLabel(thisWeek)} label={`Studied this week${prevDays.length ? ` · ${delta >= 0 ? '+' : '−'}${hoursLabel(Math.abs(delta))}` : ''}`} />
        <Stat big={progress.quiz_avg != null ? `${Math.round(progress.quiz_avg)}%` : '–'} label={progress.quiz_avg != null ? 'Avg quiz score · last 10' : 'Avg quiz score · no quizzes yet'} />
        <Stat big={String(cards)} label="Cards reviewed this week" />
      </div>
      <div className="flex flex-wrap items-stretch gap-5">
        <ScoreChart history={progress.score_history} quizAvg={progress.quiz_avg} testAvg={progress.test_avg} />
        <MasteryCard courses={courses} progress={progress} plan={plan} />
      </div>
    </>
  );
}

/* ---------- screen ---------- */

function PlannerSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-5">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-14 w-72" />
      <Skeleton className="h-[420px] w-full rounded-card" />
      <Skeleton className="h-28 w-full rounded-card" />
    </div>
  );
}

function Notice({ children, tone }: { children: ReactNode; tone: 'ok' | 'error' }) {
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={cx('rounded-2xl px-4 py-2.5 text-sm font-semibold', tone === 'error' ? 'bg-danger-soft text-danger' : 'bg-tile text-ink-violet')}>
      {children}
    </p>
  );
}

export function PlannerScreen() {
  const { profile } = useAuth();
  const [mode, setMode] = useState<Mode>('week');
  const [cursor, setCursor] = useState(() => appNow());
  const [replanned, setReplanned] = useState(false);

  const today = appNow();
  const todayKey = dayKey(today);
  const monday = weekStart(cursor);
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const from = mode === 'week' ? dayKey(week[0]) : dayKey(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
  const to = mode === 'week' ? dayKey(week[6]) : dayKey(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0));

  const range = useQuery<PlannerRange>(['planner', 'range', from, to], (c) => getPlannerRange(c, from, to), { demo: () => demoPlannerRange(from, to) });
  const courseQ = useQuery(['courses', 'planner'], (c) => listCourses(c), { demo: demoCourseList });
  const planQ = useQuery(['plan'], (c) => getStudyPlan(c), { demo: demoStudyPlan });
  const progressQ = useQuery(['progress', 'planner', 14], (c) => getProgress(c, { days: 14 }), { demo: () => demoProgress(14) });
  const replanRun = useMutation(() => replan(client));

  const courseList = (courseQ.data ?? []).filter((c) => !c.is_archived);
  const courseMap = new Map((courseQ.data ?? []).map((c) => [c.id, c]));
  const plan = planQ.data ?? null;
  const goal = profile?.daily_goal_minutes ?? plan?.daily_goal_minutes ?? 30;

  async function toggle(s: StudySession, done: boolean) {
    const cur = range.data;
    if (!cur) return;
    range.setData({ ...cur, sessions: cur.sessions.map((x) => (x.id === s.id ? { ...x, done } : x)) });
    try {
      await setSessionDone(client, s.id, done);
    } catch {
      range.setData(cur);
    }
  }

  async function onReplan() {
    setReplanned(false);
    const res = await replanRun.run();
    if (res.ok) {
      setReplanned(true);
      invalidateQueries('planner');
      invalidateQueries('plan');
    }
  }

  function step(dir: -1 | 1) {
    setCursor((c) => (mode === 'week' ? addDays(c, dir * 7) : new Date(c.getFullYear(), c.getMonth() + dir, 1)));
  }

  const label =
    mode === 'week'
      ? `${monthShort(week[0].getMonth())} ${week[0].getDate()} – ${monthShort(week[6].getMonth())} ${week[6].getDate()}`
      : `${monthLong(cursor.getMonth())} ${cursor.getFullYear()}`;
  const examCount = plan?.insights.exams.length ?? plan?.exam_count ?? 0;
  const subtitle = `${examCount > 0 ? `Auto-built around ${examCount} ${examCount === 1 ? 'exam' : 'exams'}` : 'No upcoming exams to plan around'} · ${goal} min daily goal`;
  const rest = new Set(plan?.insights.rest_days ?? []);

  if (range.loading && !range.data) return <PlannerSkeleton />;
  if (range.error && !range.data) return <ErrorState message={range.error} onRetry={range.reload} />;
  const data = range.data ?? { sessions: [], exams: [] };

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.025em] text-heading">Study plan</h1>
          <p className="mt-1 text-p text-body">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton label={mode === 'week' ? 'Previous week' : 'Previous month'} onClick={() => step(-1)} className="size-10">
            <ChevronLeft size={20} aria-hidden />
          </IconButton>
          <b className="min-w-[104px] text-center text-[15px] text-text" aria-live="polite">
            {label}
          </b>
          <IconButton label={mode === 'week' ? 'Next week' : 'Next month'} onClick={() => step(1)} className="size-10">
            <ChevronRight size={20} aria-hidden />
          </IconButton>
          <Button variant="secondary" size="sm" className="h-11 px-[18px] text-[14px]" aria-pressed={mode === 'month'} onClick={() => setMode((m) => (m === 'week' ? 'month' : 'week'))}>
            {mode === 'week' ? 'Month' : 'Week'}
          </Button>
          <Button size="sm" className="h-11 px-[18px] text-[14px]" icon={<Sparkles size={20} aria-hidden />} loading={replanRun.loading} onClick={onReplan}>
            Re-plan
          </Button>
        </div>
      </header>
      {replanRun.error && <Notice tone="error">{replanRun.error}</Notice>}
      {replanned && !replanRun.error && <Notice tone="ok">Re-plan requested. Your study plan will refresh in a moment.</Notice>}

      <Card as="section" aria-label={mode === 'week' ? 'Week plan' : 'Month plan'} className="p-4">
        {mode === 'week' ? (
          <WeekCard days={week} sessions={data.sessions} exams={data.exams} courses={courseMap} rest={rest} todayKey={todayKey} onToggle={toggle} />
        ) : (
          <MonthCard
            cursor={cursor}
            sessions={data.sessions}
            exams={data.exams}
            courses={courseMap}
            todayKey={todayKey}
            onPickDay={(d) => {
              setCursor(d);
              setMode('week');
            }}
          />
        )}
        {data.sessions.length === 0 && <p className="mt-3 text-sm text-body">Nothing is planned {mode === 'week' ? 'this week' : 'this month'} yet. Add an exam with “Add to study planner” or hit Re-plan to build a plan.</p>}
        {plan && plan.insights.exams.length > 0 && (
          <ul className="mt-3.5 flex flex-wrap gap-4 text-[12px] font-bold text-body" aria-label="Exams">
            {plan.insights.exams.slice(0, 6).map((e, i) => {
              const d = parseDay(e.day);
              return (
                <li key={e.exam_id} className="inline-flex items-center gap-1.5">
                  <span aria-hidden className={cx('size-2.5 rounded', accent(courseMap.get(e.course_id)?.color).solid)} />
                  {`${e.course_name} · ${i === 0 ? `${e.exam_name.toLowerCase()} ` : ''}${monthShort(d.getMonth())} ${d.getDate()}`}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {progressQ.error && !progressQ.data ? (
        <ErrorState message={progressQ.error} onRetry={progressQ.reload} />
      ) : progressQ.data ? (
        <ProgressSection progress={progressQ.data} plan={plan} courses={courseList} />
      ) : (
        <Skeleton className="h-48 w-full rounded-card" />
      )}
    </>
  );
}
