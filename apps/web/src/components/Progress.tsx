import type { ReactNode } from 'react';

import { cx } from './cx';

/** 8px rounded bar (design .bar). value 0..1. Fill colour via fillClass, e.g. "bg-green-fg". */
export function ProgressBar({ value, label, fillClass = 'bg-ink-violet', trackClass = 'bg-track', className }: { value: number; label: string; fillClass?: string; trackClass?: string; className?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={cx('h-2 flex-1 overflow-hidden rounded-lg', trackClass, className)}>
      <div className={cx('h-full rounded-lg', fillClass)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Circular progress. value 0..1; colours are CSS colours such as var(--color-green-fg). */
export function ProgressRing({
  value,
  label,
  size = 64,
  stroke = 8,
  color = 'var(--color-ink-violet)',
  track = 'var(--color-segment-bg)',
  children,
}: {
  value: number;
  label: string;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} className="relative flex-none" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} />
      </svg>
      {children && <div className="absolute inset-0 flex items-center justify-center">{children}</div>}
    </div>
  );
}
