'use client';

import { listMediaMaterials, listStudySets, type DbStudySetKind, type MediaMaterial, type StudySetOverview } from '@stoodley/core';
import { Check, ChevronDown, Headphones, LayoutGrid, List, Mic, PlayCircle, Video } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { ButtonLink, Chip, cx, EmptyState, ErrorState, LoadingState, Mascot, SearchField, courseSwatch } from '@/components';
import { useQuery } from '@/hooks/use-query';

import { clock, minutesOf } from '@/features/lectures/format';
import { materialErrorCopy, youtubeIdOf, youtubeThumb } from '@/features/lectures/link';

import { demoLibrary, demoMedia } from './demo';
import { itemHref, itemSortTime, itemText, KIND_META, KIND_ORDER, when } from './format';

type Filter = 'all' | 'videos' | DbStudySetKind;

/** A library card: a generated study set, or a video / audio / recording material. */
type Entry =
  | { type: 'set'; id: string; title: string; courseId: string; recent: number; created: number; set: StudySetOverview }
  | { type: 'media'; id: string; title: string; courseId: string; recent: number; created: number; media: MediaMaterial };
type Sort = 'recent' | 'title' | 'created';
type View = 'grid' | 'list';

const SORTS: readonly { value: Sort; label: string }[] = [
  { value: 'recent', label: 'Recent' },
  { value: 'created', label: 'Newest' },
  { value: 'title', label: 'A to Z' },
];
const PAGE = 24;

const chipClass = 'h-[38px] px-4 text-[14px]';

/** Chip that opens a small listbox (design: dropdown chip with chevron). */
function DropdownChip<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label}: ${current?.label ?? ''}`}
        onClick={() => setOpen((o) => !o)}
        className={cx('inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] border-chip-border bg-white text-sm font-semibold text-heading transition-colors hover:bg-surface-soft', chipClass)}>
        {current?.label}
        <ChevronDown size={16} aria-hidden />
      </button>
      {open && (
        <ul id={id} role="listbox" aria-label={label} className="absolute right-0 z-20 mt-2 max-h-72 min-w-44 overflow-y-auto rounded-2xl border border-card-border bg-white p-1.5 shadow-float">
          {options.map((o) => (
            <li key={o.value} role="option" aria-selected={o.value === value}>
              <button
                type="button"
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold text-heading hover:bg-surface-soft">
                {o.label}
                {o.value === value && <Check size={16} aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ItemCard({ item, view }: { item: StudySetOverview; view: View }) {
  const meta = KIND_META[item.kind];
  const text = itemText(item);
  const Icon = meta.icon;
  const dot = <span aria-hidden className={cx('size-2 flex-none rounded-[3px]', courseSwatch[item.course_color] ?? 'bg-violet-fg')} />;
  const bar =
    text.progress != null ? (
      <div role="progressbar" aria-label={`${item.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(text.progress * 100)} className="h-1.5 overflow-hidden rounded-md bg-track">
        <div className={cx('h-full rounded-md', meta.fill)} style={{ width: `${Math.round(text.progress * 100)}%` }} />
      </div>
    ) : null;

  const base = 'rounded-card border border-card-border bg-white p-[18px] text-text shadow-card transition-colors font-medium hover:text-heading hover:border-border';
  const tile = (
    <span aria-hidden className={cx('flex size-11 flex-none items-center justify-center rounded-tile', meta.tile)}>
      <Icon size={20} />
    </span>
  );
  const badge = <span className={cx('inline-flex flex-none items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap', meta.pill)}>{meta.badge}</span>;
  const course = (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] font-bold text-body">
      {dot}
      <span className="truncate">{text.course}</span>
    </span>
  );

  if (view === 'list') {
    return (
      <Link href={itemHref(item)} className={cx(base, 'flex flex-wrap items-center gap-x-4 gap-y-2 px-[18px] py-3.5')}>
        {tile}
        <span className="flex min-w-[180px] flex-[1_1_240px] flex-col gap-1">
          <b className="text-base">{item.title}</b>
          {course}
        </span>
        <span className="flex min-w-[140px] flex-[1_1_180px] flex-col gap-1.5">
          {bar}
          <span className="text-sm text-body">{text.meta}</span>
        </span>
        {badge}
      </Link>
    );
  }
  return (
    <Link href={itemHref(item)} className={cx(base, 'flex flex-col gap-2.5')}>
      <span className="flex items-center justify-between gap-2">
        {tile}
        {badge}
      </span>
      <b className="text-base">{item.title}</b>
      {course}
      {bar}
      <span className="text-sm font-medium text-body">{text.meta}</span>
    </Link>
  );
}

function MediaThumb({ media, className }: { media: MediaMaterial; className: string }) {
  const [broken, setBroken] = useState(false);
  const videoId = youtubeIdOf(media.source_url);
  if (videoId && !broken) {
    // eslint-disable-next-line @next/next/no-img-element -- remote YouTube thumbnail; next/image would need remotePatterns
    return <img src={youtubeThumb(videoId)} alt="" loading="lazy" onError={() => setBroken(true)} onLoad={(e) => e.currentTarget.naturalWidth <= 120 && setBroken(true)} className={cx('bg-tile object-cover', className)} />;
  }
  const Icon = videoId ? PlayCircle : media.kind === 'video' ? Video : media.kind === 'audio' ? Headphones : Mic;
  return (
    <span aria-hidden className={cx('flex items-center justify-center bg-blue-bg text-blue-fg', className)}>
      <Icon size={22} />
    </span>
  );
}

function MediaCard({ media, view }: { media: MediaMaterial; view: View }) {
  const isYoutube = !!youtubeIdOf(media.source_url);
  const badgeText = media.kind === 'recording' ? 'Lecture' : media.kind === 'audio' ? 'Audio' : 'Video summary';
  const status = media.status === 'failed' ? 'Failed' : media.status !== 'ready' ? 'Processing' : null;
  const length = media.duration_seconds ? (minutesOf(media.duration_seconds) ?? clock(media.duration_seconds)) : null;
  const meta = [length, when(media.created_at, 'day')].filter(Boolean).join(' · ');
  const base = 'rounded-card border border-card-border bg-white font-medium text-text shadow-card transition-colors hover:border-border hover:text-heading';
  const badge = status ? (
    <span className="inline-flex flex-none items-center rounded-full bg-warn-soft px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap text-warn-text uppercase">{status}</span>
  ) : (
    <span className="inline-flex flex-none items-center rounded-full bg-blue-bg px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap text-blue-deep">{badgeText}</span>
  );
  const course = (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] font-bold text-body">
      <span aria-hidden className={cx('size-2 flex-none rounded-[3px]', courseSwatch[media.course_color] ?? 'bg-violet-fg')} />
      <span className="truncate">
        {media.course_name}
        {isYoutube ? ' · YouTube' : ''}
      </span>
    </span>
  );
  const detail =
    media.status === 'failed' ? (
      <span className="text-sm font-semibold text-danger">{materialErrorCopy(media.error)}</span>
    ) : (
      <span className="text-sm font-medium text-body">{media.status === 'ready' ? meta || 'Ready' : 'Transcript and notes on the way'}</span>
    );
  const href = `/lectures/${media.id}`;

  if (view === 'list') {
    return (
      <Link href={href} className={cx(base, 'flex flex-wrap items-center gap-x-4 gap-y-2 px-[18px] py-3.5')}>
        <MediaThumb media={media} className="h-11 w-[78px] flex-none overflow-hidden rounded-tile" />
        <span className="flex min-w-[180px] flex-[1_1_240px] flex-col gap-1">
          <b className="text-base">{media.title}</b>
          {course}
        </span>
        <span className="flex min-w-[140px] flex-[1_1_180px] flex-col gap-1">{detail}</span>
        {badge}
      </Link>
    );
  }
  return (
    <Link href={href} className={cx(base, 'flex flex-col overflow-hidden')}>
      <MediaThumb media={media} className="aspect-video w-full" />
      <span className="flex flex-col items-start gap-2.5 p-[18px]">
        {badge}
        <b className="text-base">{media.title}</b>
        {course}
        {detail}
      </span>
    </Link>
  );
}

function MakeCard() {
  return (
    <Link
      href="/create"
      className="flex flex-col items-center justify-center gap-2.5 rounded-card border-2 border-dashed border-radio-border bg-surface-soft/60 p-[18px] text-center font-medium text-text hover:text-heading">
      <Mascot size={64} />
      <b className="text-[15px] text-ink-violet">Make something new</b>
      <span className="text-sm text-body">Upload a file or paste a link</span>
    </Link>
  );
}

export function LibraryScreen() {
  const { data, loading, error, reload } = useQuery(['library'], (c) => listStudySets(c), { demo: demoLibrary });
  const mediaQuery = useQuery(['library', 'media'], (c) => listMediaMaterials(c), { demo: demoMedia });
  const [filter, setFilter] = useState<Filter>('all');
  const [course, setCourse] = useState('all');
  const [sort, setSort] = useState<Sort>('recent');
  const [view, setView] = useState<View>('grid');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);

  const entries = useMemo((): Entry[] => {
    const sets = (data ?? []).map((set): Entry => ({ type: 'set', id: set.id, title: set.title, courseId: set.course_id, recent: itemSortTime(set), created: new Date(set.created_at).getTime(), set }));
    const vids = (mediaQuery.data ?? []).map((media): Entry => ({ type: 'media', id: media.id, title: media.title, courseId: media.course_id, recent: new Date(media.created_at).getTime(), created: new Date(media.created_at).getTime(), media }));
    return [...sets, ...vids];
  }, [data, mediaQuery.data]);

  const courses = useMemo(() => {
    const m = new Map<string, string>();
    (data ?? []).forEach((s) => m.set(s.course_id, s.course_name));
    (mediaQuery.data ?? []).forEach((v) => m.set(v.course_id, v.course_name));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data, mediaQuery.data]);

  const counts = useMemo(() => {
    const c: Partial<Record<DbStudySetKind, number>> = {};
    (data ?? []).forEach((s) => {
      c[s.kind] = (c[s.kind] ?? 0) + 1;
    });
    return c;
  }, [data]);
  const videoCount = mediaQuery.data?.length ?? 0;

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchesType = (e: Entry) => filter === 'all' || (e.type === 'media' ? filter === 'videos' : e.set.kind === filter);
    const list = entries.filter((e) => matchesType(e) && (course === 'all' || e.courseId === course) && (!q || e.title.toLowerCase().includes(q)));
    if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'created') list.sort((a, b) => b.created - a.created);
    else list.sort((a, b) => b.recent - a.recent);
    return list;
  }, [entries, filter, course, search, sort]);

  const reset = () => setShown(PAGE);

  if (loading) return <LoadingState label="Loading your library" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const all = entries;

  const typeChips: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: all.length },
    ...KIND_ORDER.filter((k) => (counts[k] ?? 0) > 0 || k === filter).map((k) => ({ key: k as Filter, label: KIND_META[k].chip, count: counts[k] ?? 0 })),
    ...(videoCount > 0 || filter === 'videos' ? [{ key: 'videos' as Filter, label: 'Videos', count: videoCount }] : []),
  ];
  const courseOptions = [{ value: 'all', label: 'All courses' }, ...courses.map(([id, name]) => ({ value: id, label: name }))];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-h1 text-heading">Library</h1>
          <p className="mt-1 text-[15px] text-body">{`${all.length} ${all.length === 1 ? 'item' : 'items'} across ${courses.length} ${courses.length === 1 ? 'course' : 'courses'}`}</p>
        </div>
        <div className="flex flex-[1_1_360px] flex-wrap items-center justify-end gap-3">
          <SearchField
            label="Search your library"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              reset();
            }}
          />
          <div role="group" aria-label="View" className="flex rounded-full border-[1.5px] border-border bg-white p-[3px]">
            {(['grid', 'list'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-label={v === 'grid' ? 'Grid view' : 'List view'}
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cx('flex h-[34px] w-[38px] cursor-pointer items-center justify-center rounded-full transition-colors', view === v ? 'bg-ink-violet text-white' : 'text-body hover:text-heading')}>
                {v === 'grid' ? <LayoutGrid size={18} aria-hidden /> : <List size={18} aria-hidden />}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter by type" className="flex flex-wrap items-center gap-2">
          {typeChips.map((c) => (
            <Chip
              key={c.key}
              selected={filter === c.key}
              className={chipClass}
              onClick={() => {
                setFilter(c.key);
                reset();
              }}>
              {`${c.label} · ${c.count}`}
            </Chip>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <DropdownChip
            label="Course"
            value={course}
            options={courseOptions}
            onChange={(v) => {
              setCourse(v);
              reset();
            }}
          />
          <DropdownChip label="Sort" value={sort} options={SORTS} onChange={setSort} />
        </div>
      </div>

      {all.length === 0 ? (
        <EmptyState
          title="Your library is empty"
          body="Upload notes or a lecture and Stoodley will make study sets for you."
          action={<ButtonLink href="/create">Create something</ButtonLink>}
        />
      ) : items.length === 0 ? (
        <EmptyState title="No matches" body="Try a different search or filter." />
      ) : (
        <>
          <div className={view === 'grid' ? 'grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4' : 'flex flex-col gap-3'}>
            {items.slice(0, shown).map((e) => (e.type === 'set' ? <ItemCard key={e.id} item={e.set} view={view} /> : <MediaCard key={e.id} media={e.media} view={view} />))}
            {view === 'grid' && items.length <= shown && <MakeCard />}
          </div>
          {items.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="mx-auto inline-flex h-10 cursor-pointer items-center rounded-full border-[1.5px] border-border bg-white px-5 text-sm font-bold text-heading hover:bg-surface-soft">
              {`Show more (${items.length - shown} left)`}
            </button>
          )}
        </>
      )}
    </>
  );
}
