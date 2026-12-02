import type { ComponentProps, ReactNode } from 'react';

import { cx } from './cx';

/** 36px pill chip (design .chip); `selected` = Ink Violet (.on). Renders a button when onClick is set, else a span. */
export function Chip({ selected = false, icon, children, className, onClick, ...rest }: { selected?: boolean; icon?: ReactNode; children: ReactNode } & ComponentProps<'button'>) {
  const cls = cx(
    'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-sm font-semibold',
    selected ? 'border-ink-violet bg-ink-violet text-white' : 'border-chip-border bg-white text-heading',
    onClick && 'cursor-pointer transition-colors',
    onClick && !selected && 'hover:bg-surface-soft',
    className,
  );
  if (!onClick) return <span className={cls}>{icon}{children}</span>;
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} {...rest} className={cls}>
      {icon}
      {children}
    </button>
  );
}

/** Small uppercase pill (type badges: "QUIZ", "PDF"). Pass accent classes, e.g. "bg-blue-bg text-blue-fg". */
export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-extrabold tracking-[0.04em] uppercase', className)}>{children}</span>;
}
