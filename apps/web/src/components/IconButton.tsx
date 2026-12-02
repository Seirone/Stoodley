import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

import { cx } from './cx';

const base = 'inline-flex size-11 flex-none items-center justify-center rounded-full border border-card-border bg-white text-heading transition-colors hover:bg-surface-soft hover:text-heading cursor-pointer';

/** 44px round icon button (design .ib). `label` is required: it is the accessible name. */
export function IconButton({ label, children, className, ...rest }: { label: string; children: ReactNode } & Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={cx(base, className)}>
      {children}
    </button>
  );
}

export function IconLink({ label, children, className, ...rest }: { label: string; children: ReactNode } & Omit<ComponentProps<typeof Link>, 'children'>) {
  return (
    <Link aria-label={label} title={label} {...rest} className={cx(base, className)}>
      {children}
    </Link>
  );
}
