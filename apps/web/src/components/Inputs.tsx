'use client';

import { Search } from 'lucide-react';
import { useId, type ComponentProps, type ReactNode } from 'react';

import { cx } from './cx';

/** Labelled text field (46px, 16px radius). */
export function TextField({ label, hint, error, className, ...rest }: { label: string; hint?: string; error?: string | null } & ComponentProps<'input'>) {
  const id = useId();
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-bold text-heading">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-d` : undefined}
        {...rest}
        className="h-[46px] rounded-tile border-[1.5px] border-border bg-white px-4 text-[15px] text-text placeholder:text-placeholder focus:border-purple focus:outline-none"
      />
      {(error || hint) && (
        <span id={`${id}-d`} className={cx('text-sm', error ? 'text-danger' : 'text-body')}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}

/** Search pill (design .search): 46px, white, border, icon left. */
export function SearchField({ label = 'Search', className, ...rest }: { label?: string } & ComponentProps<'input'>) {
  return (
    <label className={cx('flex h-[46px] max-w-[440px] flex-[1_1_260px] items-center gap-2.5 rounded-full border-[1.5px] border-border bg-white px-[18px] text-sm text-muted focus-within:border-purple', className)}>
      <Search size={20} aria-hidden />
      <span className="sr-only">{label}</span>
      <input type="search" placeholder={label} {...rest} className="min-w-0 flex-1 bg-transparent text-text placeholder:text-muted focus:outline-none" />
    </label>
  );
}

export interface SegmentOption<T extends string | number> {
  value: T;
  label: ReactNode;
}

/**
 * Pill segmented control. variant solid = Ink Violet selected with white text (default);
 * tabs = white selected with dark text (content tabs like Summary / Key terms).
 */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  variant = 'solid',
  label,
  className,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  variant?: 'solid' | 'tabs';
  /** Accessible name for the group. */
  label: string;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cx('flex gap-1 rounded-full bg-segment-bg p-1', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cx(
              'h-[38px] flex-1 cursor-pointer truncate rounded-full px-3 text-sm font-bold transition-colors',
              on ? (variant === 'tabs' ? 'bg-white text-heading shadow-[0_1px_4px_rgba(31,17,71,0.12)]' : 'bg-ink-violet text-white') : 'text-body hover:text-heading',
            )}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** 44x26 switch (on = Ink Violet). */
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative h-[26px] w-11 flex-none cursor-pointer rounded-full transition-colors disabled:opacity-50', checked ? 'bg-ink-violet' : 'bg-toggle-off')}>
      <span className={cx('absolute top-[3px] size-5 rounded-full bg-white shadow transition-[left]', checked ? 'left-[21px]' : 'left-[3px]')} />
    </button>
  );
}

/** Round 24px check (design .ck / .ck.n). Controlled; label is the accessible name. */
export function RoundCheck({ checked, onChange, label }: { checked: boolean; onChange?: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange?.(!checked)}
      className={cx('flex size-6 flex-none cursor-pointer items-center justify-center rounded-full', checked ? 'bg-ink-violet text-white' : 'border-2 border-radio-border bg-white')}>
      {checked && (
        <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12l5 5 9-10" />
        </svg>
      )}
    </button>
  );
}
