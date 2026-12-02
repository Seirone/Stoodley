import { listNotifications, markNotificationsRead, type NotificationItem, type StoodleyClient } from '@stoodley/core';

import { demoResolve, isDemo } from '@/lib/demo';

import { demoMarkRead, demoNotifications } from './demo';

export const PAGE_SIZE = 20;

export async function fetchNotifications(client: StoodleyClient, before?: string): Promise<NotificationItem[]> {
  if (isDemo) return demoResolve(demoNotifications(before, PAGE_SIZE), 150);
  return listNotifications(client, { limit: PAGE_SIZE, before });
}

export async function markRead(client: StoodleyClient, ids: readonly number[] | 'all'): Promise<number> {
  if (isDemo) return demoResolve(demoMarkRead(ids), 80);
  return markNotificationsRead(client, ids);
}
