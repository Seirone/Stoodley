import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { LectureScreen } from '@/features/lectures/LectureScreen';

export const metadata: Metadata = { title: 'Lecture notes' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <LectureScreen />
    </Suspense>
  );
}
