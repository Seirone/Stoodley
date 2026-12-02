import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingState } from '@/components';
import { SettingsScreen } from '@/features/settings/SettingsScreen';

export const metadata: Metadata = { title: 'Settings' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <SettingsScreen />
    </Suspense>
  );
}
