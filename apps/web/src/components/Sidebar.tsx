'use client';

import { getEntitlement, listCourses, summarizeSubscription, type CourseOverview } from '@stoodley/core';
import { Bell, Book, CalendarDays, ChevronDown, Home, Layers, MessageSquare, Mic, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { demoCourseList } from '@/features/courses/demo';
import { useUnreadCount } from '@/features/notifications/useUnreadCount';
import { demoEntitlement } from '@/lib/demo-billing';
import { useAuth, useInitials } from '@/hooks/use-auth';
import { useQuery } from '@/hooks/use-query';
import { DEMO_NOW, isDemo } from '@/lib/demo';

import { cx } from './cx';
import { Mascot } from './Mascot';
import { Wordmark } from './Wordmark';

const NAV = [
  { href: '/', label: 'Home', icon: Home, match: (p: string) => p === '/' },
  { href: '/courses', label: 'Courses', icon: Book, match: (p: string) => p.startsWith('/courses') },
  { href: '/library', label: 'Library', icon: Layers, match: (p: string) => p.startsWith('/library') || p.startsWith('/notes') },
  { href: '/tutor', label: 'AI Tutor', icon: MessageSquare, match: (p: string) => p.startsWith('/tutor') },
  { href: '/lectures', label: 'Lectures', icon: Mic, match: (p: string) => p.startsWith('/lectures') },
  { href: '/planner', label: 'Planner & progress', icon: CalendarDays, match: (p: string) => p.startsWith('/planner') },
  { href: '/notifications', label: 'Notifications', icon: Bell, match: (p: string) => p.startsWith('/notifications') },
] as const;

/** Course colour key -> swatch class (fg of the accent family). */
export const courseSwatch: Record<string, string> = {
  violet: 'bg-violet-fg',
  blue: 'bg-blue-fg',
  green: 'bg-green-fg',
  pink: 'bg-pink-fg',
  amber: 'bg-amber-fg',
  coral: 'bg-coral-fg',
  teal: 'bg-teal-fg',
};

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const now = isDemo ? DEMO_NOW : new Date();
  const d = Math.ceil((new Date(iso).getTime() - now.getTime()) / 86_400_000);
  return d >= 0 ? d : null;
}

function CourseLink({ course, active }: { course: CourseOverview; active: boolean }) {
  const days = daysUntil(course.next_exam_at);
  return (
    <Link
      href={`/courses/${course.id}`}
      aria-current={active ? 'page' : undefined}
      className={cx('flex h-[38px] items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-text hover:bg-white/60 hover:text-text', active && 'bg-white')}>
      <span aria-hidden className={cx('size-2.5 rounded', courseSwatch[course.color] ?? 'bg-violet-fg')} />
      <span className="flex-1 truncate">{course.name}</span>
      {days !== null && (
        <span className="text-[11px] font-extrabold text-ink-violet" title={`${course.next_exam_name ?? 'Exam'} in ${days} days`}>
          {days}d
        </span>
      )}
    </Link>
  );
}

/** App sidebar (design WebSidebar): wordmark, Create, main nav, my courses, Pro card, profile row. */
export function Sidebar() {
  const pathname = usePathname();
  const { profile, user, signOut } = useAuth();
  const initials = useInitials();
  const courses = useQuery(['courses', 'active'], (c) => listCourses(c), { demo: () => demoCourseList.filter((c) => !c.is_archived) });
  const entitlement = useQuery(['entitlement'], (c) => getEntitlement(c), { demo: demoEntitlement });
  const sub = entitlement.data ? summarizeSubscription(entitlement.data, isDemo ? DEMO_NOW : new Date()) : null;
  const level = profile?.study_level ? profile.study_level.replace(/_/g, ' ').replace(/^\w/, (ch) => ch.toUpperCase()) : null;
  const schoolLine = profile?.school?.trim() || level;
  const unread = useUnreadCount();

  return (
    <nav aria-label="Main" className="flex flex-col gap-[18px] px-4 py-[22px]">
      <Link href="/" className="px-1.5" aria-label="Stoodley home">
        <Wordmark size={30} />
      </Link>

      <Link href="/create" className="flex h-12 items-center justify-center gap-2 rounded-full bg-ink-violet text-[15px] font-bold text-white shadow-cta hover:bg-heading hover:text-white">
        <Plus size={20} strokeWidth={2.4} aria-hidden />
        Create
      </Link>

      <ul className="flex flex-col gap-1">
        {NAV.map(({ href, label, icon: Icon, match }) => {
          const on = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={on ? 'page' : undefined}
                className={cx('flex h-11 items-center gap-3 rounded-nav px-3 text-sm font-bold', on ? 'bg-white text-ink-violet hover:text-ink-violet' : 'text-text-soft hover:bg-white/60 hover:text-heading')}>
                <Icon size={20} aria-hidden />
                <span className="flex-1">{label}</span>
                {href === '/notifications' && unread > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-extrabold text-white">
                    {unread > 99 ? '99+' : unread}
                    <span className="sr-only"> unread</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      {(courses.data?.length ?? 0) > 0 && (
        <div className="flex flex-col gap-1">
          <span className="px-3 pb-1 text-[11px] font-extrabold tracking-[0.06em] text-muted">MY COURSES</span>
          {courses.data!.map((c) => (
            <CourseLink key={c.id} course={c} active={pathname === `/courses/${c.id}`} />
          ))}
        </div>
      )}

      {sub?.isPro ? (
        <Link href="/settings/subscription" className="relative flex flex-col gap-2 overflow-hidden rounded-panel bg-ink-violet p-4 text-white hover:text-white">
          <Mascot size={76} className="absolute -right-3.5 -bottom-3.5" />
          <span className="text-[11px] font-extrabold text-gold">STOODLEY PRO</span>
          <span className="max-w-[140px] text-sm leading-[1.35] font-bold">Unlimited uploads, podcasts &amp; tutor</span>
          {sub.periodEnd && (
            <span className="text-xs text-on-dark-soft">
              Active until {new Date(sub.periodEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </span>
          )}
        </Link>
      ) : sub ? (
        <Link href="/settings/subscription" className="relative flex flex-col gap-2 overflow-hidden rounded-panel bg-ink-violet p-4 text-white hover:text-white">
          <Mascot size={76} className="absolute -right-3.5 -bottom-3.5" />
          <span className="text-[11px] font-extrabold text-gold">GO PRO</span>
          <span className="max-w-[140px] text-sm leading-[1.35] font-bold">Unlimited uploads, podcasts &amp; tutor</span>
        </Link>
      ) : null}

      <details className="group relative">
        <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-xl p-1.5 hover:bg-white/60 [&::-webkit-details-marker]:hidden">
          <span className="flex size-[38px] items-center justify-center rounded-full bg-tile text-[13px] font-extrabold text-ink-violet">{initials}</span>
          <span className="flex-1 text-sm leading-tight font-bold">
            {profile?.full_name ?? user?.fullName ?? user?.email ?? 'Your account'}
            {schoolLine && <span className="block truncate text-xs font-semibold text-body">{schoolLine}</span>}
          </span>
          <ChevronDown size={18} className="text-body transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="absolute bottom-full left-0 mb-2 flex w-full flex-col rounded-tile border border-card-border bg-white p-1.5 shadow-float">
          <Link href="/settings" className="rounded-sm px-3 py-2 text-sm font-semibold text-text hover:bg-surface-soft">
            Settings
          </Link>
          <Link href="/settings/subscription" className="rounded-sm px-3 py-2 text-sm font-semibold text-text hover:bg-surface-soft">
            Subscription
          </Link>
          <button type="button" onClick={() => void signOut()} className="cursor-pointer rounded-sm px-3 py-2 text-left text-sm font-semibold text-danger hover:bg-danger-soft">
            Sign out
          </button>
        </div>
      </details>
    </nav>
  );
}
