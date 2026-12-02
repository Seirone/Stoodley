import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { CourseScreen } from '@/features/courses/CourseScreen';

export const metadata: Metadata = { title: 'Course' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <CourseScreen />
    </Suspense>
  );
}
