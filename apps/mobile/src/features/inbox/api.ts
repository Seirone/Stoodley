import { countUnreadNotifications, listNotifications, markNotificationsRead, type NotificationItem } from '@stoodley/core';

import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';
import { invalidateQueries } from '@/hooks/use-query';

import { demoInbox, demoMarkRead } from './demo';

export const PAGE_SIZE = 20;

/** Next page of the inbox (older than `before`). First page comes from useQuery. */
export async function loadMoreNotifications(before: string): Promise<NotificationItem[]> {
  if (isDemo) return demoResolve(demoInbox.filter((n) => n.created_at < before), 300);
  return listNotifications(client, { limit: PAGE_SIZE, before });
}

export async function fetchNotifications(): Promise<NotificationItem[]> {
  return listNotifications(client, { limit: PAGE_SIZE });
}

export async function fetchUnreadCount(): Promise<number> {
  return countUnreadNotifications(client);
}

/** Marks rows read, then refreshes the badge and the list. */
export async function markRead(ids: readonly number[] | 'all'): Promise<void> {
  if (isDemo) {
    demoMarkRead(ids);
    await demoResolve(null, 150);
  } else {
    await markNotificationsRead(client, ids);
  }
  invalidateQueries('notifications');
}
