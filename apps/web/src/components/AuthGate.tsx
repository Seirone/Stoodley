'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { useAuth } from '@/hooks/use-auth';

import { ErrorState, LoadingState } from './States';

/** Shows children only when signed in; sends signed-out visitors to /sign-in. Demo mode starts signed in. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, error, retry } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === 'signedOut') router.replace('/sign-in');
  }, [status, router]);
  if (status === 'ready') return <>{children}</>;
  if (status === 'error') return <ErrorState message={error ?? 'Could not load your profile.'} onRetry={retry} />;
  return <LoadingState />;
}
