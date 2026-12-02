'use client';

import { courseFormSchema, getCourse, type CourseOverview, type Exam } from '@stoodley/core';
import { Plus, Trash2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Button, ButtonLink, Card, CardHeader, ErrorState, IconButton, LoadingState, PageHeader, TextField, Toggle, cx } from '@/components';
import { useMutation } from '@/hooks/use-mutation';
import { invalidateQueries, useQuery } from '@/hooks/use-query';
import { ACCENTS } from '@/lib/styles';

import { deleteCourse, saveCourse, setCourseArchived, type ExamDraft } from './actions';
import { demoCourseDetail } from './demo';

const COLOR_KEYS = Object.keys(ACCENTS);
const COLOR_LABEL: Record<string, string> = { violet: 'Purple', blue: 'Blue', green: 'Green', pink: 'Pink', amber: 'Gold', coral: 'Orange', teal: 'Teal' };
const pad = (n: number) => String(n).padStart(2, '0');

interface ExamState {
  key: string;
  id?: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  hasTime: boolean;
  /** HH:MM */
  time: string;
  score: number | null;
}

interface Initial {
  name: string;
  code: string;
  instructor: string;
  term: string;
  color: string;
  exams: ExamState[];
  planner: boolean;
  reminders: boolean;
  archived: boolean;
}

function toExamState(e: Exam): ExamState {
  const d = new Date(e.starts_at);
  return {
    key: e.id,
    id: e.id,
    name: e.name,
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    hasTime: e.has_time,
    time: e.has_time ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '09:00',
    score: e.score_percent,
  };
}

function initialFor(c: (CourseOverview & { exams: Exam[] }) | undefined): Initial {
  if (!c) return { name: '', code: '', instructor: '', term: '', color: 'violet', exams: [], planner: true, reminders: true, archived: false };
  return {
    name: c.name,
    code: c.code ?? '',
    instructor: c.instructor ?? '',
    term: c.term ?? '',
    color: c.color,
    exams: c.exams.map(toExamState),
    planner: c.exams[0]?.add_to_planner ?? true,
    reminders: c.exams[0]?.countdown_reminders ?? true,
    archived: c.is_archived,
  };
}

/** Create (/courses/new) and edit (/courses/[courseId]/edit). */
export function CourseFormScreen({ mode }: { mode: 'new' | 'edit' }) {
  const { courseId } = useParams<{ courseId?: string }>();
  const course = useQuery(['course', courseId ?? '', 'edit'], (c) => getCourse(c, courseId as string), {
    demo: () => demoCourseDetail(courseId ?? ''),
    enabled: mode === 'edit' && !!courseId,
  });
  if (mode === 'edit') {
    if (course.loading) return <LoadingState label="Loading course" />;
    if (course.error || !course.data) return <ErrorState message={course.error ?? 'Course not found.'} onRetry={course.reload} />;
  }
  return <CourseForm mode={mode} courseId={mode === 'edit' ? courseId : undefined} initial={initialFor(mode === 'edit' ? course.data : undefined)} />;
}

let draftCounter = 0;

function CourseForm({ mode, courseId, initial }: { mode: 'new' | 'edit'; courseId?: string; initial: Initial }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [code, setCode] = useState(initial.code);
  const [instructor, setInstructor] = useState(initial.instructor);
  const [term, setTerm] = useState(initial.term);
  const [color, setColor] = useState(initial.color);
  const [exams, setExams] = useState<ExamState[]>(initial.exams);
  const [removed, setRemoved] = useState<string[]>([]);
  const [planner, setPlanner] = useState(initial.planner);
  const [reminders, setReminders] = useState(initial.reminders);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null);

  const save = useMutation(saveCourse);
  const del = useMutation(deleteCourse);
  const archive = useMutation(setCourseArchived);

  const backHref = courseId ? `/courses/${courseId}` : '/courses';

  const addExam = () => {
    draftCounter += 1;
    setExams((list) => [...list, { key: `new-${draftCounter}`, name: 'Final exam', date: '', hasTime: true, time: '09:00', score: null }]);
  };
  const changeExam = (key: string, patch: Partial<ExamState>) => setExams((list) => list.map((e) => (e.key === key ? { ...e, ...patch } : e)));
  const removeExam = (key: string) => {
    const gone = exams.find((e) => e.key === key);
    if (gone?.id) setRemoved((r) => [...r, gone.id as string]);
    setExams((list) => list.filter((e) => e.key !== key));
  };

  const onSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    const next: Record<string, string> = {};
    const form = { name, code: code || null, instructor: instructor || null, term: term || null, color };
    const parsed = courseFormSchema.safeParse(form);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? 'name');
        next[field] = field === 'name' && !name.trim() ? 'Give your course a name.' : issue.message;
      }
    }
    const drafts: ExamDraft[] = [];
    for (const e of exams) {
      const examName = e.name.trim() || 'Final exam';
      if (!e.date) next[`${e.key}.date`] = 'Pick a date.';
      if (examName.length > 80) next[`${e.key}.name`] = 'Keep the name under 80 characters.';
      if (e.date) {
        const [y, m, d] = e.date.split('-').map(Number);
        const [hh, mm] = e.hasTime && e.time ? e.time.split(':').map(Number) : [0, 0];
        drafts.push({ id: e.id, name: examName, starts_at: new Date(y!, m! - 1, d, hh, mm).toISOString(), has_time: e.hasTime && !!e.time, score_percent: e.score });
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success) return;
    const res = await save.run({ courseId, form: parsed.data, exams: drafts, removedExamIds: removed, addToPlanner: planner, countdownReminders: reminders });
    if (!res.ok) return;
    invalidateQueries('course');
    router.replace(`/courses/${res.value}`);
  };

  const onDelete = async () => {
    if (!courseId) return;
    const res = await del.run(courseId);
    if (!res.ok) return;
    invalidateQueries('course');
    router.replace('/courses');
  };
  const onArchive = async () => {
    if (!courseId) return;
    const res = await archive.run(courseId, !initial.archived);
    if (!res.ok) return;
    invalidateQueries('course');
    router.replace('/courses');
  };

  const error = save.error ?? del.error ?? archive.error;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <PageHeader
        kicker={mode === 'new' ? 'Courses' : initial.name}
        title={mode === 'new' ? 'New course' : 'Edit course'}
        subtitle={mode === 'new' ? 'Add a course, then upload materials and set your exam dates.' : 'Update the details and exam dates for this course.'}
        actions={
          <>
            <ButtonLink variant="secondary" href={backHref}>
              Cancel
            </ButtonLink>
            <Button type="submit" loading={save.loading}>
              {mode === 'new' ? 'Create course' : 'Save changes'}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-6">
          <Card className="flex flex-col gap-4 p-6">
            <CardHeader title="Course details" />
            <TextField label="Course name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Biology 101" maxLength={80} autoComplete="off" error={errors.name} />
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(170px,100%),1fr))] gap-4">
              <TextField label="Course code (optional)" value={code} onChange={(e) => setCode(e.target.value)} placeholder="BIO 101" maxLength={20} autoComplete="off" error={errors.code} />
              <TextField label="Term (optional)" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Fall 2026" maxLength={40} autoComplete="off" error={errors.term} />
            </div>
            <TextField label="Instructor (optional)" value={instructor} onChange={(e) => setInstructor(e.target.value)} placeholder="Dr. Alvarez" maxLength={80} autoComplete="off" error={errors.instructor} />
            <div role="radiogroup" aria-label="Course colour" className="flex flex-col gap-2">
              <span className="text-sm font-bold text-heading">Colour</span>
              <div className="flex flex-wrap gap-2">
                {COLOR_KEYS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={color === k}
                    aria-label={COLOR_LABEL[k] ?? k}
                    onClick={() => setColor(k)}
                    className={cx('flex size-10 cursor-pointer items-center justify-center rounded-full border-2', color === k ? 'border-ink-violet' : 'border-transparent hover:border-border')}>
                    <span className={cx('size-7 rounded-full', ACCENTS[k]?.solid)} />
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {mode === 'edit' && (
            <Card className="flex flex-col gap-3 p-6">
              <CardHeader title="Manage course" />
              {confirm === null && (
                <div className="flex flex-wrap gap-3">
                  <Button variant="secondary" size="sm" onClick={() => setConfirm('archive')}>
                    {initial.archived ? 'Unarchive course' : 'Archive course'}
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => setConfirm('delete')}>
                    Delete course
                  </Button>
                </div>
              )}
              {confirm === 'archive' && (
                <div role="alert" className="flex flex-col gap-3">
                  <p className="text-sm text-body">{initial.archived ? 'Move this course back to your active courses?' : 'Archived courses move to the bottom of your course list. You can restore them any time.'}</p>
                  <div className="flex flex-wrap gap-3">
                    <Button size="sm" loading={archive.loading} onClick={onArchive}>
                      {initial.archived ? 'Yes, unarchive' : 'Yes, archive'}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setConfirm(null)}>
                      Keep as is
                    </Button>
                  </div>
                </div>
              )}
              {confirm === 'delete' && (
                <div role="alert" className="flex flex-col gap-3">
                  <p className="text-sm font-semibold text-danger">Delete this course? Its exams, materials and study sets are removed permanently. This cannot be undone.</p>
                  <div className="flex flex-wrap gap-3">
                    <Button variant="danger" size="sm" loading={del.loading} onClick={onDelete}>
                      Yes, delete course
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setConfirm(null)}>
                      Keep course
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-[1.2_1_360px] flex-col gap-6">
          <Card className="flex flex-col gap-4 p-6">
            <CardHeader
              title="Exams"
              action={
                <Button variant="secondary" size="sm" icon={<Plus size={16} aria-hidden />} onClick={addExam}>
                  Add exam
                </Button>
              }
            />
            {exams.length === 0 && <p className="text-sm text-body">No exams yet. Add one to get a countdown and study plan.</p>}
            {exams.map((e, i) => (
              <div key={e.key} className="flex flex-col gap-3 rounded-tile border border-card-border bg-surface-soft p-4">
                <div className="flex items-end gap-3">
                  <TextField className="min-w-0 flex-1" label={`Exam ${i + 1} name`} value={e.name} onChange={(ev) => changeExam(e.key, { name: ev.target.value })} placeholder="Final exam" error={errors[`${e.key}.name`]} />
                  <IconButton label={`Remove ${e.name || 'exam'}`} onClick={() => removeExam(e.key)}>
                    <Trash2 size={20} aria-hidden />
                  </IconButton>
                </div>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(170px,100%),1fr))] gap-4">
                  <TextField label="Date" type="date" value={e.date} onChange={(ev) => changeExam(e.key, { date: ev.target.value })} error={errors[`${e.key}.date`]} />
                  <TextField label="Time" type="time" value={e.time} disabled={!e.hasTime} onChange={(ev) => changeExam(e.key, { time: ev.target.value })} />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-bold text-heading">Set a start time</span>
                  <Toggle label={`Set a start time for ${e.name || 'exam'}`} checked={e.hasTime} onChange={(v) => changeExam(e.key, { hasTime: v })} />
                </div>
              </div>
            ))}
          </Card>

          <Card className="flex flex-col gap-4 p-6">
            <CardHeader title="Planning" />
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col">
                <span className="text-[15px] font-bold text-text">Add to study planner</span>
                <span className="text-sm text-body">Daily sessions until the exam</span>
              </div>
              <Toggle label="Add to study planner" checked={planner} onChange={setPlanner} />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col">
                <span className="text-[15px] font-bold text-text">Countdown reminders</span>
                <span className="text-sm text-body">7, 3 and 1 day before</span>
              </div>
              <Toggle label="Countdown reminders" checked={reminders} onChange={setReminders} />
            </div>
          </Card>
        </div>
      </div>

      {(error || Object.keys(errors).length > 0) && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error ?? 'Fix the highlighted fields and try again.'}
        </p>
      )}
    </form>
  );
}
