import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { CreateScreen } from '@/features/create/CreateScreen';

export const metadata: Metadata = { title: 'Create' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <CreateScreen />
    </Suspense>
  );
}
