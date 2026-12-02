import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { SubscriptionScreen } from '@/features/settings/SubscriptionScreen';

export const metadata: Metadata = { title: 'Subscription' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <SubscriptionScreen />
    </Suspense>
  );
}
