'use client';

import { countUnreadNotifications } from '@stoodley/core';
import { useEffect } from 'react';

import { useQuery } from '@/hooks/use-query';

import { demoUnreadCount } from './demo';

/** Unread notification count for badges. Refetches on window focus; `markRead` callers invalidate `notifications`. */
export function useUnreadCount(): number {
  const { data, refresh } = useQuery(['notifications', 'unread'], (c) => countUnreadNotifications(c), { demo: demoUnreadCount });
  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);
  return data ?? 0;
}
