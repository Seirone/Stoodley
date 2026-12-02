import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { LecturesScreen } from '@/features/lectures/LecturesScreen';

export const metadata: Metadata = { title: 'Lectures' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <LecturesScreen />
    </Suspense>
  );
}
