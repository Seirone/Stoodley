import type { ComponentProps } from 'react';

import { cx } from './cx';

/** White card (design .card): 1px card-border, 24px radius, 20px padding, soft shadow. Override padding with className (p-4, p-0...). */
export function Card({ className, as: Tag = 'div', ...rest }: Omit<ComponentProps<'div'>, 'ref'> & { as?: 'div' | 'section' | 'article' }) {
  return <Tag {...rest} className={cx('rounded-card border border-card-border bg-white p-5 shadow-card', className)} />;
}

/** Card heading row: h2 title on the left, optional action (link/button) on the right. */
export function CardHeader({ title, action, className }: { title: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-wrap items-center justify-between gap-3', className)}>
      <h2 className="text-h2 text-text">{title}</h2>
      {action}
    </div>
  );
}
