import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { PlannerScreen } from '@/features/planner/PlannerScreen';

export const metadata: Metadata = { title: 'Planner & progress' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <PlannerScreen />
    </Suspense>
  );
}
