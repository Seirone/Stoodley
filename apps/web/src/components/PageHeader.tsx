import type { ReactNode } from 'react';

/** Top row of a page (design .top): kicker + h1 + subtitle on the left, actions on the right; wraps on narrow widths. */
export function PageHeader({ kicker, title, subtitle, actions }: { kicker?: ReactNode; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        {kicker && <p className="text-sm font-bold text-body">{kicker}</p>}
        <h1 className="text-h1 text-heading">{title}</h1>
        {subtitle && <p className="text-p text-text-soft">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}
