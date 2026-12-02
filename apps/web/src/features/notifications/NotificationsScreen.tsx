'use client';

import { notificationText, type NotificationItem } from '@stoodley/core';
import { BellRing, CalendarClock, Flame, Sparkles, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button, Card, cx, EmptyState, ErrorState, LoadingState, PageHeader } from '@/components';
import { invalidateQueries, useQuery } from '@/hooks/use-query';
import { useMutation } from '@/hooks/use-mutation';
import { client } from '@/lib/client';

import { demoNotifications } from './demo';
import { fetchNotifications, markRead, PAGE_SIZE } from './actions';
import { relativeTime, webHref } from './format';

const ICONS: Record<NotificationItem['kind'], { icon: LucideIcon; tile: string }> = {
  study_set_ready: { icon: Sparkles, tile: 'bg-violet-bg text-violet-fg' },
  daily_reminder: { icon: BellRing, tile: 'bg-blue-bg text-blue-fg' },
  streak_at_risk: { icon: Flame, tile: 'bg-amber-bg text-amber-fg' },
  exam_countdown: { icon: CalendarClock, tile: 'bg-coral-bg text-coral-fg' },
};

export function NotificationsScreen() {
  const router = useRouter();
  const first = useQuery(['notifications', 'list'], (c) => fetchNotifications(c), { demo: () => demoNotifications(undefined, PAGE_SIZE) });
  const [more, setMore] = useState<NotificationItem[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [readNow, setReadNow] = useState<Set<number>>(new Set());
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const mark = useMutation(markRead);

  if (first.loading) return <LoadingState label="Loading notifications" />;
  if (first.error && !first.data) return <ErrorState message={first.error} onRetry={first.reload} />;

  const items = [...(first.data ?? []), ...more];
  const isUnread = (n: NotificationItem) => n.read_at === null && !readNow.has(n.id);
  const hasUnread = items.some(isUnread);
  const lastPageFull = more.length > 0 ? !exhausted : (first.data?.length ?? 0) >= PAGE_SIZE;
  const canLoadMore = lastPageFull && items.length > 0;

  async function open(n: NotificationItem) {
    const target = webHref(n, notificationText(n).url);
    if (isUnread(n)) {
      setReadNow((s) => new Set(s).add(n.id));
      const res = await mark.run(client, [n.id]);
      if (res.ok) invalidateQueries('notifications');
      else setReadNow((s) => { const next = new Set(s); next.delete(n.id); return next; });
    }
    router.push(target);
  }

  async function markAll() {
    const res = await mark.run(client, 'all');
    if (res.ok) {
      setReadNow(new Set(items.map((n) => n.id)));
      invalidateQueries('notifications');
    }
  }

  async function loadMore() {
    const last = items[items.length - 1];
    if (!last) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await fetchNotifications(client, last.created_at);
      setMore((m) => [...m, ...page]);
      setExhausted(page.length < PAGE_SIZE);
    } catch (e) {
      setMoreError(e instanceof Error ? e.message : 'Could not load more notifications.');
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex max-w-[760px] flex-col gap-6">
      <PageHeader
        title="Notifications"
        subtitle="Reminders, exam countdowns and new study sets."
        actions={
          items.length > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => void markAll()} disabled={!hasUnread || mark.loading}>
              Mark all as read
            </Button>
          ) : undefined
        }
      />

      {items.length === 0 ? (
        <EmptyState title="You're all caught up" body="Reminders, exam countdowns and new study sets will show up here." />
      ) : (
        <Card className="p-2">
          <ul className="flex flex-col">
            {items.map((n) => {
              const t = notificationText(n);
              const { icon: Icon, tile } = ICONS[n.kind];
              const unread = isUnread(n);
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void open(n)}
                    className="flex w-full cursor-pointer items-start gap-3.5 rounded-tile p-3 text-left hover:bg-surface-soft">
                    <span aria-hidden className={cx('flex size-11 flex-none items-center justify-center rounded-tile', tile)}>
                      <Icon size={20} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={cx('text-p text-heading', unread ? 'font-extrabold' : 'font-semibold')}>{t.title}</span>
                      <span className="text-sm text-body">{t.body}</span>
                      <span className="text-[12px] font-semibold text-muted">{relativeTime(n.created_at)}</span>
                    </span>
                    {unread && (
                      <>
                        <span aria-hidden className="mt-2 size-2.5 flex-none rounded-full bg-purple" />
                        <span className="sr-only">Unread</span>
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {moreError && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {moreError}
        </p>
      )}
      {mark.error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {mark.error}
        </p>
      )}
      {canLoadMore && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
