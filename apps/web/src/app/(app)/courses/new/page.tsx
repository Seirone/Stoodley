import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { CourseFormScreen } from '@/features/courses/CourseFormScreen';

export const metadata: Metadata = { title: 'New course' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <CourseFormScreen mode="new" />
    </Suspense>
  );
}
