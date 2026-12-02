'use client';

import { classifyLink, listCourses, quotaFromError, type DbStudySetKind, type Difficulty, type GenerationOutputInput, type GenerationResult } from '@stoodley/core';
import { Camera, Check, ChevronDown, FileText, Link2, Mic, Minus, Pencil, PlayCircle, Plus, Sparkles, Upload, X } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useId, useRef, useState, type DragEvent, type ReactNode } from 'react';

import { Button, ButtonLink, Card, Chip, cx, EmptyState, ErrorState, IconButton, LoadingState, Mascot, ProgressBar, SegmentedControl } from '@/components';
import { courseSwatch } from '@/components/Sidebar';
import { demoCourseList } from '@/features/courses/demo';
import { useAuth } from '@/hooks/use-auth';
import { useMutation } from '@/hooks/use-mutation';
import { useQuery } from '@/hooks/use-query';

import { addLink, createTextNote, submitGeneration, uploadFile } from './actions';
import { initialUploads } from './demo';
import { badgeFor, formatBytes, linkErrorMessage, materialKindFor, plural, QUOTA_MESSAGE } from './helpers';
import type { Tone, UploadItem } from './types';

type Source = 'upload' | 'video' | 'notes' | 'scan';

const TONE: Record<Tone, string> = {
  pink: 'bg-pink-bg text-pink-fg',
  coral: 'bg-coral-bg text-coral-fg',
  blue: 'bg-blue-bg text-blue-fg',
  green: 'bg-green-bg text-green-fg',
  teal: 'bg-teal-bg text-teal-fg',
  amber: 'bg-amber-bg text-amber-fg',
};

const SOURCES: { id: Source | 'record'; title: string; sub: string; tone: Tone | 'red'; icon: ReactNode }[] = [
  { id: 'upload', title: 'Upload files', sub: 'PDF, slides, docs', tone: 'pink', icon: <FileText size={20} aria-hidden /> },
  { id: 'record', title: 'Record lecture', sub: 'Live transcript', tone: 'red', icon: <Mic size={20} aria-hidden /> },
  { id: 'video', title: 'YouTube / video', sub: 'Paste link or upload', tone: 'blue', icon: <PlayCircle size={20} aria-hidden /> },
  { id: 'notes', title: 'Notes', sub: 'Type or paste text', tone: 'amber', icon: <Pencil size={20} aria-hidden /> },
  { id: 'scan', title: 'Scan photo', sub: 'From your phone', tone: 'green', icon: <Camera size={20} aria-hidden /> },
];

const OUTPUTS: { kind: DbStudySetKind; label: string }[] = [
  { kind: 'notes', label: 'Notes' },
  { kind: 'flashcards', label: 'Flashcards' },
  { kind: 'quiz', label: 'Quiz' },
  { kind: 'written_test', label: 'Written test' },
  { kind: 'podcast', label: 'Podcast' },
  { kind: 'lesson', label: 'Lesson' },
];

const QUIZ_COUNTS = [10, 15, 20, 30] as const;
const PODCAST_LENGTHS = [5, 10, 20] as const;
const DIFFICULTIES = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
] as const;

const ACCEPT: Record<Source, string> = {
  upload: '.pdf,.ppt,.pptx,.key,.doc,.docx,.txt,.md,.rtf,image/*,audio/*,video/*',
  video: 'audio/*,video/*',
  scan: 'image/*',
  notes: '',
};

const DROP_COPY: Record<Exclude<Source, 'notes'>, [string, string]> = {
  upload: ['Drag & drop files here', 'PDF, PPTX, DOCX, images, audio or video · up to 500 MB each'],
  video: ['Drop a video or audio file', 'MP4, MOV, WEBM, MP3, M4A or WAV · up to 500 MB each'],
  scan: ['Drop photos of your notes', 'JPG, PNG or HEIC · up to 500 MB each'],
};

function Step({ n, label, done }: { n: number; label: string; done: boolean }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className={cx('flex size-[30px] items-center justify-center rounded-full border-2 text-[13px] font-extrabold', done ? 'border-ink-violet bg-ink-violet text-white' : 'border-border bg-white text-body')}>{n}</span>
      <span className={cx('text-sm font-bold', done ? 'text-text' : 'text-body')}>{label}</span>
      {done && <span className="sr-only">(done)</span>}
    </li>
  );
}

function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  const cls = 'text-lbl uppercase text-body';
  return htmlFor ? (
    <label htmlFor={htmlFor} className={cls}>
      {children}
    </label>
  ) : (
    <p className={cls}>{children}</p>
  );
}

function Stepper({ label, value, onChange, canDec, canInc }: { label: string; value: number; onChange: (dir: -1 | 1) => void; canDec: boolean; canInc: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-divider py-3 text-[14px] font-bold text-text">
      <span>{label}</span>
      <span className="flex items-center gap-3">
        <IconButton label={`Fewer ${label.toLowerCase()}`} className="size-9 disabled:opacity-40" disabled={!canDec} onClick={() => onChange(-1)}>
          <Minus size={14} aria-hidden />
        </IconButton>
        <b className="w-[26px] text-center" aria-live="polite">
          {value}
        </b>
        <IconButton label={`More ${label.toLowerCase()}`} className="size-9 disabled:opacity-40" disabled={!canInc} onClick={() => onChange(1)}>
          <Plus size={14} aria-hidden />
        </IconButton>
      </span>
    </div>
  );
}

const tileBase = 'flex flex-col gap-2.5 rounded-[20px] border-[1.5px] p-4 text-left transition-colors cursor-pointer';

export function CreateScreen() {
  const params = useSearchParams();
  const { profile } = useAuth();
  const courses = useQuery(['courses', 'active'], (c) => listCourses(c), { demo: () => demoCourseList.filter((c) => !c.is_archived) });

  const [source, setSource] = useState<Source>('upload');
  const [picked, setPicked] = useState<string | null>(params.get('course'));
  const [uploads, setUploads] = useState<UploadItem[]>(initialUploads);
  const [outputs, setOutputs] = useState<Set<DbStudySetKind>>(() => new Set<DbStudySetKind>(['notes', 'flashcards', 'quiz', 'podcast']));
  const [flashcards, setFlashcards] = useState(30);
  const [quizCount, setQuizCount] = useState<(typeof QUIZ_COUNTS)[number]>(15);
  const [podcastMin, setPodcastMin] = useState<(typeof PODCAST_LENGTHS)[number]>(10);
  const [difficultyPick, setDifficulty] = useState<Difficulty | null>(null);
  const [dragging, setDragging] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteText, setNoteText] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [overQuota, setOverQuota] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [result, setResult] = useState<GenerationResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const courseId = useId();
  const generate = useMutation((input: Parameters<typeof submitGeneration>[0]) => submitGeneration(input));
  const addNote = useMutation(createTextNote);
  const importLink = useMutation(async (courseId: string, url: string, title: string, kind: 'youtube' | 'media') => {
    try {
      return await addLink(courseId, url, title, kind);
    } catch (e) {
      setOverQuota(!!quotaFromError(e));
      throw new Error(linkErrorMessage(e));
    }
  });

  const list = courses.data ?? [];
  const course = list.find((c) => c.id === picked) ?? list[0];
  const difficulty: Difficulty = difficultyPick ?? profile?.default_difficulty ?? 'medium';
  const ready = uploads.filter((u) => u.status === 'uploaded' && u.materialId);
  const selected = OUTPUTS.filter((o) => outputs.has(o.kind));

  if (courses.loading) return <LoadingState />;
  if (courses.error) return <ErrorState message={courses.error} onRetry={() => void courses.reload()} />;
  if (!course) {
    return <EmptyState title="Create a course first" body="Study material lives in a course. Add one, then come back to upload." action={<ButtonLink href="/courses">Go to courses</ButtonLink>} />;
  }
  const activeCourse = course;

  const patch = (id: string, p: Partial<UploadItem>) => setUploads((s) => s.map((u) => (u.id === id ? { ...u, ...p } : u)));

  function addFiles(files: FileList | File[]) {
    setUploadError(null);
    setOverQuota(false);
    for (const file of Array.from(files)) {
      const kind = materialKindFor(file.name, file.type);
      const { ext, tone } = badgeFor(kind);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setUploads((s) => [...s, { id, name: file.name, ext, tone, meta: formatBytes(file.size), status: 'uploading', progress: 0, materialId: null }]);
      uploadFile(activeCourse.id, file, kind, (f) => patch(id, { progress: f }))
        .then((materialId) => patch(id, { status: 'uploaded', progress: 1, materialId }))
        .catch((e: unknown) => {
          const msg = (e as { message?: string })?.message ?? 'Upload failed';
          if (quotaFromError(e)) setOverQuota(true);
          patch(id, { status: 'error', error: msg === 'file_too_large' ? 'This file is over the 500 MB limit.' : quotaFromError(e) ? QUOTA_MESSAGE : msg });
        });
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  }

  async function saveNote() {
    const text = noteText.trim();
    const res = await addNote.run(activeCourse.id, noteTitle.trim(), text);
    if (!res.ok) return;
    setUploads((s) => [...s, { id: res.value, name: noteTitle.trim(), ext: 'TXT', tone: 'amber', meta: plural(text.split(/\s+/).length, 'word'), status: 'uploaded', progress: 1, materialId: res.value }]);
    setNoteTitle('');
    setNoteText('');
  }

  const link = linkUrl.trim() ? classifyLink(linkUrl) : null;

  async function saveLink() {
    if (!link?.ok) return;
    setOverQuota(false);
    const title = linkTitle.trim();
    const res = await importLink.run(activeCourse.id, link.url, title, link.type);
    if (!res.ok) return;
    const ext = link.type === 'youtube' ? 'YT' : link.kind === 'audio' ? 'AUD' : 'VID';
    const host = new URL(link.url).hostname.replace(/^www\./, '');
    setUploads((s) => [...s, { id: res.value, name: title || link.suggestedTitle, ext, tone: 'blue', meta: `Link · ${host}`, status: 'uploaded', progress: 1, materialId: res.value, href: `/lectures/${res.value}` }]);
    setLinkUrl('');
    setLinkTitle('');
  }

  async function onGenerate() {
    setUploadError(null);
    setOverQuota(false);
    const outs = selected.map(({ kind }): GenerationOutputInput => {
      switch (kind) {
        case 'notes':
          return { kind, difficulty, settings: {} };
        case 'flashcards':
          return { kind, difficulty, settings: { count: flashcards } };
        case 'quiz':
          return { kind, difficulty, settings: { question_count: quizCount, timed: false } };
        case 'written_test':
          return { kind, difficulty, settings: { question_count: 10 } };
        case 'lesson':
          return { kind, difficulty, settings: {} };
        case 'podcast':
          return { kind, difficulty, settings: { length_minutes: podcastMin, style: 'deep_dive' } };
      }
    });
    const res = await generate.run({ course_id: activeCourse.id, material_ids: ready.map((u) => u.materialId as string), outputs: outs });
    if (res.ok) setResult(res.value);
  }

  const toggle = (k: DbStudySetKind) =>
    setOutputs((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const sourceTile = (s: (typeof SOURCES)[number]) => {
    const on = s.id === source;
    const cls = cx(tileBase, on ? 'border-ink-violet bg-surface-tint' : 'border-card-border bg-white hover:border-border');
    const body = (
      <>
        <span className={cx('flex size-[42px] items-center justify-center rounded-[14px]', s.tone === 'red' ? 'bg-danger-soft text-danger' : TONE[s.tone])}>{s.icon}</span>
        <span className="flex flex-col">
          <b className="text-[15px] text-text">{s.title}</b>
          <span className="text-sm font-medium text-body">{s.sub}</span>
        </span>
      </>
    );
    if (s.id === 'record') {
      return (
        <Link key={s.id} href="/lectures" className={cls}>
          {body}
        </Link>
      );
    }
    return (
      <button key={s.id} type="button" aria-pressed={on} className={cls} onClick={() => setSource(s.id as Source)}>
        {body}
      </button>
    );
  };

  const processing = result !== null;
  const err = uploadError ?? generate.error ?? addNote.error ?? importLink.error;

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-h1 text-heading">Add study material</h1>
          <p className="mt-1 text-[15px] text-body">Upload anything from class. Stoodley turns it into study tools.</p>
        </div>
        <ol className="flex flex-wrap items-center gap-2.5 pt-2" aria-label="Progress">
          <Step n={1} label="Source" done />
          <Step n={2} label="Generate" done={ready.length > 0 || processing} />
          <Step n={3} label="Processing" done={processing} />
        </ol>
      </header>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5">
          {result ? (
            <Card className="flex flex-col items-center gap-3 p-8 text-center">
              <Mascot size={84} />
              <h2 className="text-h2 text-text">Making {plural(result.items.length, 'study set')}</h2>
              <p className="max-w-md text-p text-body">This takes about a minute. We will let you know when they are ready, so you can leave this page.</p>
              <ul className="flex flex-wrap justify-center gap-2">
                {selected.map((o) => (
                  <li key={o.kind}>
                    <Chip>{o.label}</Chip>
                  </li>
                ))}
              </ul>
              <div className="mt-1 flex flex-wrap justify-center gap-3">
                <ButtonLink href={`/courses/${activeCourse.id}`}>Open {activeCourse.name}</ButtonLink>
                <ButtonLink href="/library" variant="secondary">
                  Go to library
                </ButtonLink>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setResult(null);
                    setUploads([]);
                  }}>
                  Add more material
                </Button>
              </div>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">{SOURCES.map(sourceTile)}</div>

              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                accept={ACCEPT[source]}
                aria-label="Choose files"
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              {source === 'notes' ? (
                <Card className="flex flex-col gap-3 p-[22px]">
                  <h2 className="text-h2 text-text">Type or paste notes</h2>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-lbl uppercase text-body">Title</span>
                    <input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} maxLength={120} placeholder="e.g. Week 6 lecture notes" className="h-12 rounded-[14px] border-[1.5px] border-border bg-white px-3.5 text-[15px] font-semibold text-text placeholder:text-placeholder" />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-lbl uppercase text-body">Notes</span>
                    <textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={8} placeholder="Paste or type your notes here" className="rounded-[14px] border-[1.5px] border-border bg-white p-3.5 text-[15px] font-medium text-text placeholder:text-placeholder" />
                  </label>
                  <div>
                    <Button loading={addNote.loading} disabled={!noteTitle.trim() || !noteText.trim()} onClick={() => void saveNote()}>
                      Add notes
                    </Button>
                  </div>
                </Card>
              ) : (
                <>
                  {source === 'video' && (
                    <>
                      <Card className="flex flex-col gap-3 p-[22px]">
                        <h2 className="text-h2 text-text">Add a YouTube or media link</h2>
                        <label className="flex flex-col gap-1.5">
                          <span className="text-lbl uppercase text-body">Link</span>
                          <span className="flex h-12 items-center gap-2.5 rounded-[14px] border-[1.5px] border-border bg-white px-3.5 focus-within:border-purple">
                            <Link2 size={18} aria-hidden className="flex-none text-body" />
                            <input
                              type="url"
                              inputMode="url"
                              value={linkUrl}
                              onChange={(e) => setLinkUrl(e.target.value)}
                              placeholder="https://www.youtube.com/watch?v=… or https://…/lecture.mp3"
                              aria-describedby="link-status"
                              aria-invalid={link?.ok === false ? true : undefined}
                              className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-text outline-none placeholder:text-placeholder"
                            />
                          </span>
                        </label>
                        <p id="link-status" role="status" className="min-h-5 text-sm font-semibold">
                          {link?.ok ? (
                            <span className="inline-flex items-center gap-1.5 text-success">
                              <Check size={16} aria-hidden />
                              {link.type === 'youtube' ? 'YouTube video' : link.kind === 'audio' ? 'Audio file' : 'Video file'}
                            </span>
                          ) : link ? (
                            <span className="text-danger">{link.message}</span>
                          ) : (
                            <span className="font-medium text-body">Paste a YouTube video or a direct link to an audio or video file.</span>
                          )}
                        </p>
                        <label className="flex flex-col gap-1.5">
                          <span className="text-lbl uppercase text-body">Title (optional)</span>
                          <input
                            value={linkTitle}
                            onChange={(e) => setLinkTitle(e.target.value)}
                            maxLength={200}
                            placeholder={link?.ok && link.type === 'media' ? link.suggestedTitle : 'We use the video title'}
                            className="h-12 rounded-[14px] border-[1.5px] border-border bg-white px-3.5 text-[15px] font-semibold text-text placeholder:text-placeholder"
                          />
                        </label>
                        <div>
                          <Button loading={importLink.loading} disabled={!link?.ok} onClick={() => void saveLink()}>
                            Add link
                          </Button>
                        </div>
                      </Card>
                      <div className="flex items-center gap-3 text-[13px] font-semibold text-body" aria-hidden>
                        <span className="h-px flex-1 bg-divider" />
                        or
                        <span className="h-px flex-1 bg-divider" />
                      </div>
                    </>
                  )}
                  <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  className={cx('flex flex-col items-center gap-3 rounded-[28px] border-2 border-dashed border-dashed-border px-6 py-10 text-center', dragging ? 'bg-surface-tint' : 'bg-page-soft')}>
                  <Mascot size={84} />
                  <b className="text-xl text-heading">{DROP_COPY[source][0]}</b>
                  <p className="text-[14px] text-body">{DROP_COPY[source][1]}</p>
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
                    <Button className="h-11" icon={<Upload size={18} aria-hidden />} onClick={() => fileInput.current?.click()}>
                      Browse files
                    </Button>
                    <Chip className="h-11 px-4">Google Drive</Chip>
                    <Chip className="h-11 px-4">OneDrive</Chip>
                  </div>
                  </div>
                </>
              )}

              {err && (
                <p role="alert" className="text-sm font-semibold text-danger">
                  {err}{' '}
                  {overQuota && (
                    <Link href="/settings/subscription" className="underline">
                      See your plan
                    </Link>
                  )}
                </p>
              )}

              {uploads.length > 0 && (
                <Card className="px-[22px] py-2">
                  <ul>
                    {uploads.map((u, i) => (
                      <li key={u.id} className={cx('flex flex-wrap items-center gap-3.5 py-3.5', i > 0 && 'border-t border-divider')}>
                        <span className={cx('flex size-10 flex-none items-center justify-center rounded-xl text-[10px] font-extrabold', TONE[u.tone])}>{u.ext}</span>
                        <div className="flex min-w-[180px] flex-1 flex-col">
                          <b className="break-words text-[15px] text-text">{u.name}</b>
                          <span className="text-sm text-body">{u.status === 'error' ? <span className="font-semibold text-danger">{u.error}</span> : u.meta}</span>
                        </div>
                        {u.href && (
                          <Link href={u.href} className="text-[13px] font-extrabold text-ink-violet underline">
                            Open
                          </Link>
                        )}
                        {u.status === 'uploaded' && (
                          <span className="inline-flex items-center gap-1.5 text-[13px] font-extrabold text-success">
                            <Check size={18} aria-hidden />
                            Uploaded
                          </span>
                        )}
                        {u.status === 'uploading' && (
                          <span className="flex items-center gap-2">
                            <ProgressBar value={u.progress} label={`Uploading ${u.name}`} className="h-1.5 w-[120px] flex-none" />
                            <span className="text-sm font-extrabold text-text">{Math.round(u.progress * 100)}%</span>
                          </span>
                        )}
                        <IconButton label={u.status === 'uploading' ? 'Cancel upload' : 'Remove file'} className="size-9" onClick={() => setUploads((s) => s.filter((x) => x.id !== u.id))}>
                          <X size={16} aria-hidden />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </div>

        <aside className="flex min-w-0 flex-[1_1_340px] flex-col gap-5">
          <Card className="flex flex-col gap-4 p-[22px]">
            <h2 className="text-h2 text-text">What should Stoodley make?</h2>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={courseId}>Course</Label>
              <div className="relative flex h-12 items-center gap-2.5 rounded-[14px] border-[1.5px] border-border bg-white px-3.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-purple">
                <span aria-hidden className={cx('size-2.5 flex-none rounded', courseSwatch[activeCourse.color] ?? 'bg-violet-fg')} />
                <select
                  id={courseId}
                  value={activeCourse.id}
                  disabled={uploads.length > 0}
                  title={uploads.length > 0 ? 'Remove the uploaded files to switch course' : undefined}
                  onChange={(e) => setPicked(e.target.value)}
                  className="h-full min-w-0 flex-1 cursor-pointer appearance-none truncate bg-transparent text-[15px] font-semibold text-text outline-none disabled:cursor-not-allowed">
                  {list.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={20} aria-hidden className="pointer-events-none flex-none text-text" />
              </div>
            </div>

            <Label>Outputs</Label>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2.5">
              {OUTPUTS.map((o) => {
                const on = outputs.has(o.kind);
                return (
                  <button
                    key={o.kind}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggle(o.kind)}
                    className={cx('flex cursor-pointer items-center gap-2.5 rounded-2xl border-[1.5px] p-3 text-[14px] font-bold text-text transition-colors', on ? 'border-ink-violet bg-surface-tint' : 'border-card-border bg-white hover:border-border')}>
                    <span aria-hidden className={cx('flex size-5 flex-none items-center justify-center rounded-md border-2 text-white', on ? 'border-ink-violet bg-ink-violet' : 'border-radio-border bg-white')}>
                      {on && <Check size={12} strokeWidth={3.5} />}
                    </span>
                    {o.label}
                  </button>
                );
              })}
            </div>

            <div>
              <Stepper label="Flashcards" value={flashcards} canDec={flashcards > 5} canInc={flashcards < 100} onChange={(d) => setFlashcards((v) => Math.min(100, Math.max(5, v + d * 5)))} />
              <Stepper label="Quiz questions" value={quizCount} canDec={quizCount > QUIZ_COUNTS[0]} canInc={quizCount < QUIZ_COUNTS[3]} onChange={(d) => setQuizCount((v) => QUIZ_COUNTS[Math.min(3, Math.max(0, QUIZ_COUNTS.indexOf(v) + d))])} />
              <div className="flex items-center justify-between gap-3 border-t border-divider py-3 text-[14px] font-bold text-text">
                <span>Podcast length</span>
                <Chip className="h-8" aria-label={`Podcast length ${podcastMin} minutes, click to change`} onClick={() => setPodcastMin((v) => PODCAST_LENGTHS[(PODCAST_LENGTHS.indexOf(v) + 1) % PODCAST_LENGTHS.length])}>
                  {podcastMin} min
                </Chip>
              </div>
            </div>

            <Label>Difficulty</Label>
            <SegmentedControl label="Difficulty" options={DIFFICULTIES} value={difficulty} onChange={setDifficulty} />

            <Button className="h-[52px] w-full text-base" icon={<Sparkles size={18} aria-hidden />} loading={generate.loading} disabled={processing || selected.length === 0 || ready.length === 0} onClick={() => void onGenerate()}>
              {selected.length === 0 ? 'Pick an output' : `Generate ${plural(selected.length, 'study set')}`}
            </Button>
            <span className="text-center text-sm text-body">{ready.length === 0 && !processing ? 'Add at least one file to continue' : 'Takes about a minute · we’ll notify you'}</span>
          </Card>
        </aside>
      </div>
    </>
  );
}
