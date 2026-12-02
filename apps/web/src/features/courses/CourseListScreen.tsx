'use client';

import { listCourses } from '@stoodley/core';
import type { CourseOverview } from '@stoodley/core';
import { Plus } from 'lucide-react';
import Link from 'next/link';

import { ButtonLink, Card, EmptyState, ErrorState, LoadingState, PageHeader, ProgressBar, courseSwatch, cx } from '@/components';
import { useQuery } from '@/hooks/use-query';

import { demoCourseList } from './demo';
import { daysUntil, formatExamDate, unit } from './format';

function CourseGrid({ list }: { list: CourseOverview[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
      {list.map((c) => {
        const days = c.next_exam_at ? daysUntil(c.next_exam_at) : null;
        return (
          <li key={c.id}>
            <Link href={`/courses/${c.id}`} className="block h-full font-medium text-text hover:text-text">
              <Card className="flex h-full flex-col gap-3 transition-colors hover:bg-surface-soft">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden className={cx('size-3 rounded', courseSwatch[c.color] ?? 'bg-violet-fg')} />
                  <span className="text-sm font-bold text-body">{[c.code, c.term].filter(Boolean).join(' · ')}</span>
                </div>
                <h2 className="text-h2 text-text">{c.name}</h2>
                {c.instructor && <p className="text-sm text-body">{c.instructor}</p>}
                <div className="flex items-center gap-2.5">
                  <ProgressBar value={unit(c.mastery)} label={`${c.name} mastery`} fillClass={courseSwatch[c.color] ?? 'bg-violet-fg'} />
                  <span className="text-sm font-extrabold text-body">{Math.round(unit(c.mastery) * 100)}%</span>
                </div>
                <p className="text-sm text-body">
                  {c.material_count} materials · {c.study_set_count} study sets
                </p>
                {c.next_exam_at && days !== null && days >= 0 && (
                  <p className="text-sm font-bold text-ink-violet">
                    {c.next_exam_name ?? 'Exam'} · {formatExamDate(c.next_exam_at)} · {days === 0 ? 'today' : `${days}d`}
                  </p>
                )}
              </Card>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function CourseListScreen() {
  const courses = useQuery(['courses', 'all'], (c) => listCourses(c, { archived: 'all' }), { demo: demoCourseList });
  if (courses.loading) return <LoadingState label="Loading courses" />;
  if (courses.error || !courses.data) return <ErrorState message={courses.error ?? 'Could not load courses.'} onRetry={courses.reload} />;

  const active = courses.data.filter((c) => !c.is_archived);
  const archived = courses.data.filter((c) => c.is_archived);
  const add = (
    <ButtonLink href="/courses/new" icon={<Plus size={20} aria-hidden />}>
      Add course
    </ButtonLink>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Courses" subtitle={`${active.length} active ${active.length === 1 ? 'course' : 'courses'}`} actions={add} />
      {active.length === 0 ? <EmptyState title="No courses yet" body="Add your first course to start organising your materials." action={add} /> : <CourseGrid list={active} />}
      {archived.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-h2 text-text">Archived</h2>
          <CourseGrid list={archived} />
        </section>
      )}
    </div>
  );
}
