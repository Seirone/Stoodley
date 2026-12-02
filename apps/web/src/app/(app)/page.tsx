import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { DashboardScreen } from '@/features/dashboard/DashboardScreen';

export const metadata: Metadata = { title: 'Home' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <DashboardScreen />
    </Suspense>
  );
}
