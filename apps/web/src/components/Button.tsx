import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

import { cx } from './cx';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  // .btn
  primary: 'bg-ink-violet text-white hover:bg-heading hover:text-white disabled:opacity-60',
  // .btn2
  secondary: 'bg-white text-heading border-[1.5px] border-border hover:bg-surface-soft hover:text-heading disabled:opacity-60',
  ghost: 'bg-transparent text-heading hover:bg-tile hover:text-heading',
  danger: 'bg-white text-danger border-[1.5px] border-danger-soft hover:bg-danger-soft hover:text-danger',
};

interface Common {
  variant?: Variant;
  /** 46px (default, design .btn) or 40px. */
  size?: 'md' | 'sm';
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

const base = 'inline-flex items-center justify-center gap-2 rounded-full font-bold whitespace-nowrap transition-colors cursor-pointer disabled:cursor-not-allowed';
const sizes = { md: 'h-[46px] px-5 text-[15px]', sm: 'h-10 px-4 text-sm' };

/** Pill button (design .btn / .btn2). Pass `href` to render a Next link styled the same. */
export function Button({ variant = 'primary', size = 'md', icon, className, children, loading, ...rest }: Common & ComponentProps<'button'> & { loading?: boolean }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || loading} aria-busy={loading || undefined} className={cx(base, sizes[size], variants[variant], className)}>
      {icon}
      {loading ? 'Working…' : children}
    </button>
  );
}

export function ButtonLink({ variant = 'primary', size = 'md', icon, className, children, ...rest }: Common & ComponentProps<typeof Link>) {
  return (
    <Link {...rest} className={cx(base, sizes[size], variants[variant], className)}>
      {icon}
      {children}
    </Link>
  );
}
