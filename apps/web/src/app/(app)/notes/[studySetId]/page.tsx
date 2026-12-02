import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { NotesScreen } from '@/features/library/NotesScreen';

export const metadata: Metadata = { title: 'Notes' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <NotesScreen />
    </Suspense>
  );
}
