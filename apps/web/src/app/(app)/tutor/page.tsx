import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { TutorScreen } from '@/features/tutor/TutorScreen';

export const metadata: Metadata = { title: 'AI Tutor' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <TutorScreen />
    </Suspense>
  );
}
