import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { LibraryScreen } from '@/features/library/LibraryScreen';

export const metadata: Metadata = { title: 'Library' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <LibraryScreen />
    </Suspense>
  );
}
