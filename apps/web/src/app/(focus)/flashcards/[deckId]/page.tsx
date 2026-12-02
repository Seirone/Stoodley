import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { FlashcardsScreen } from '@/features/study/FlashcardsScreen';

export const metadata: Metadata = { title: 'Flashcards' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <FlashcardsScreen />
    </Suspense>
  );
}
