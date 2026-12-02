import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { QuizScreen } from '@/features/study/QuizScreen';

export const metadata: Metadata = { title: 'Quiz' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <QuizScreen />
    </Suspense>
  );
}
