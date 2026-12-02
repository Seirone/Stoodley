import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { QuizResultsScreen } from '@/features/study/QuizResultsScreen';

export const metadata: Metadata = { title: 'Quiz results' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <QuizResultsScreen />
    </Suspense>
  );
}
