'use client';

import { search, SEARCH_MIN_QUERY_LENGTH, type DbStudySetKind, type SearchResult, type SearchResultType } from '@stoodley/core';
import { Book, FileText, Hash, Layers, Mic, SquarePlay, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { cx, EmptyState, ErrorState, PageHeader, Pill, SearchField, Skeleton } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { accent, KIND_LABEL, KINDS, studySetHref } from '@/lib/styles';

import { demoSearch } from './demo';

const SECTIONS: { type: SearchResultType; label: string }[] = [
  { type: 'course', label: 'Courses' },
  { type: 'study_set', label: 'Study sets' },
  { type: 'material', label: 'Materials' },
  { type: 'topic', label: 'Topics' },
];

const MEDIA_KINDS = ['audio', 'video', 'recording'];

/**
 * Where a result opens. Study set results carry the study set id (not a target id), which is what studySetHref
 * expects. Media materials open in the lecture player, other materials and topics in their course hub.
 */
export function resultHref(r: SearchResult): string | null {
  switch (r.type) {
    case 'course':
      return `/courses/${r.id}`;
    case 'study_set':
      return studySetHref((r.kind ?? 'notes') as DbStudySetKind, r.id) ?? `/courses/${r.course_id}`;
    case 'material':
      return r.kind && MEDIA_KINDS.includes(r.kind) ? `/lectures/${r.id}` : `/courses/${r.course_id}`;
    case 'topic':
      return `/courses/${r.course_id}`;
  }
}

function resultIcon(r: SearchResult): { icon: LucideIcon; tile: string } {
  if (r.type === 'course') return { icon: Book, tile: accent(r.course_color).tile };
  if (r.type === 'topic') return { icon: Hash, tile: 'bg-tile text-ink-violet' };
  if (r.type === 'study_set') {
    const k = KINDS[(r.kind ?? 'notes') as DbStudySetKind];
    return { icon: k?.icon ?? Layers, tile: k?.tile ?? 'bg-tile text-ink-violet' };
  }
  if (r.kind === 'video') return { icon: SquarePlay, tile: 'bg-blue-bg text-blue-fg' };
  if (r.kind && MEDIA_KINDS.includes(r.kind)) return { icon: Mic, tile: 'bg-green-bg text-green-fg' };
  return { icon: FileText, tile: 'bg-violet-bg text-violet-fg' };
}

function ResultRow({ r }: { r: SearchResult }) {
  const { icon: Icon, tile } = resultIcon(r);
  const href = resultHref(r) ?? '/library';
  const detail = r.type === 'study_set' ? KIND_LABEL[(r.kind ?? 'notes') as DbStudySetKind] : r.type === 'material' ? (r.kind ?? '').toUpperCase() : null;
  return (
    <li>
      <Link href={href} className="flex items-center gap-3.5 rounded-tile p-3 font-medium text-text hover:bg-surface-soft hover:text-text">
        <span aria-hidden className={cx('flex size-11 flex-none items-center justify-center rounded-tile', tile)}>
          <Icon size={20} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-p font-bold text-heading">{r.title}</span>
          {r.type === 'course' && r.subtitle && <span className="truncate text-sm text-body">{r.subtitle}</span>}
        </span>
        {detail && <span className="hidden text-[11px] font-extrabold tracking-[0.04em] text-body uppercase sm:block">{detail}</span>}
        {r.type !== 'course' && <Pill className={cx('max-w-[40%] flex-none truncate', accent(r.course_color).tint)}>{r.course_name}</Pill>}
      </Link>
    </li>
  );
}

export function SearchScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);

  // Keep the URL in step with the box, 200ms after the last keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      const next = text.trim();
      if (next === q.trim()) return;
      router.replace(next ? `${pathname}?q=${encodeURIComponent(next)}` : pathname);
    }, 200);
    return () => clearTimeout(t);
  }, [text, q, pathname, router]);

  const term = q.trim();
  const ready = term.length >= SEARCH_MIN_QUERY_LENGTH;
  const results = useQuery(['search', term], (c) => search(c, term), { demo: () => demoSearch(term), enabled: ready });
  const typing = text.trim() !== term;

  const data = ready ? results.data : undefined;
  const loading = ready && (results.loading || (results.data === undefined && !results.error));

  return (
    <div className="flex max-w-[760px] flex-col gap-6">
      <PageHeader title="Search" subtitle="Courses, study sets, materials and topics." />
      <SearchField label="Search your library" value={text} onChange={(e) => setText(e.target.value)} autoFocus className="max-w-none flex-none" />

      {!ready ? (
        <p className="text-p text-body">{text.trim().length === 0 ? 'Type at least 2 characters to search.' : 'Keep typing: search needs at least 2 characters.'}</p>
      ) : results.error && !data ? (
        <ErrorState message={results.error} onRetry={results.reload} />
      ) : loading ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Searching…</span>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : data && data.length === 0 ? (
        <EmptyState title={`No results for “${term}”`} body="Check the spelling or try a shorter word." />
      ) : (
        <div className={cx('flex flex-col gap-6', typing && 'opacity-60')} aria-live="polite">
          {SECTIONS.map(({ type, label }) => {
            const rows = (data ?? []).filter((r) => r.type === type);
            if (rows.length === 0) return null;
            return (
              <section key={type} className="flex flex-col gap-2">
                <h2 className="text-lbl uppercase text-body">
                  {label} <span className="text-muted">{rows.length}</span>
                </h2>
                <ul className="flex flex-col rounded-card border border-card-border bg-white p-2 shadow-card">
                  {rows.map((r) => (
                    <ResultRow key={`${r.type}-${r.id}`} r={r} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
