import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { CourseListScreen } from '@/features/courses/CourseListScreen';

export const metadata: Metadata = { title: 'Courses' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <CourseListScreen />
    </Suspense>
  );
}
