'use client';

import { ChevronRight, Mic, PlayCircle, Video } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { EmptyState, ErrorState, LoadingState, PageHeader, cx } from '@/components';
import { accent } from '@/lib/styles';
import { useQuery } from '@/hooks/use-query';

import { listLectures } from './api';
import { demoLectureRows } from './demo';
import { clock, minutesOf, shortDate } from './format';
import { youtubeIdOf } from './link';
import { RecordButton } from './RecordButton';

export function LecturesScreen() {
  const router = useRouter();
  const { data, loading, error, reload } = useQuery(['lectures'], listLectures, { demo: demoLectureRows });
  if (loading) return <LoadingState label="Loading lectures" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const rows = data ?? [];
  const recordCourse = rows[0]?.course.id;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Lectures"
        subtitle="Recordings, audio and videos with their transcripts and notes."
        actions={recordCourse ? <RecordButton courseId={recordCourse} onSaved={(id) => router.push(`/lectures/${id}`)} /> : undefined}
      />
      {rows.length === 0 ? (
        <EmptyState title="No lectures yet" body="Record a lecture or import audio or video from a course and it shows up here with notes." />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map(({ material, course }) => {
            const Icon = youtubeIdOf(material.source_url) ? PlayCircle : material.kind === 'video' ? Video : Mic;
            const ready = material.status === 'ready';
            return (
              <li key={material.id}>
                <Link
                  href={`/lectures/${material.id}`}
                  className="flex items-center gap-4 rounded-card border border-card-border bg-white p-4 shadow-card transition-colors hover:bg-surface-soft">
                  <span aria-hidden className={cx('flex size-12 flex-none items-center justify-center rounded-tile', accent(course.color).tile)}>
                    <Icon size={22} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-extrabold text-text">{material.title}</span>
                    <span className="truncate text-sm font-semibold text-body">
                      {course.name} · {shortDate(material.recorded_at ?? material.created_at)}
                      {material.duration_seconds ? ` · ${minutesOf(material.duration_seconds)}` : ''}
                    </span>
                  </span>
                  {!ready && <span className="rounded-full bg-warn-soft px-2.5 py-1 text-[11px] font-extrabold text-warn-text">{material.status === 'failed' ? 'FAILED' : 'PROCESSING'}</span>}
                  {material.duration_seconds ? <span className="hidden text-sm font-extrabold text-body tabular-nums sm:block">{clock(material.duration_seconds)}</span> : null}
                  <ChevronRight size={20} aria-hidden className="flex-none text-body" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
