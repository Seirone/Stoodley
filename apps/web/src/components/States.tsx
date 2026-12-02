import type { ReactNode } from 'react';

import { Button } from './Button';
import { cx } from './cx';
import { Mascot } from './Mascot';

/** Placeholder block for loading layouts. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse rounded-tile bg-tile', className)} />;
}

/** Default page loading layout (also used as Suspense fallback). */
export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{label}…</span>
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-card-border bg-white p-8 text-center">
      <Mascot size={72} />
      <p className="text-h2 text-text">Something went wrong</p>
      <p className="max-w-md text-p text-body">{message}</p>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-card-border bg-white p-8 text-center">
      <Mascot size={72} />
      <p className="text-h2 text-text">{title}</p>
      {body && <p className="max-w-md text-p text-body">{body}</p>}
      {action}
    </div>
  );
}
