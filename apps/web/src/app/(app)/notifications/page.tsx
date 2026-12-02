import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { NotificationsScreen } from '@/features/notifications/NotificationsScreen';

export const metadata: Metadata = { title: 'Notifications' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <NotificationsScreen />
    </Suspense>
  );
}
