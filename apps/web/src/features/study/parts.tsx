'use client';

import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';

import { cx } from '@/components';

/** Keyboard key hint (design .kbd). Inherits the text colour. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cx('rounded-md border-[1.5px] border-current px-[7px] py-[3px] font-sans text-[11px] leading-none font-extrabold opacity-80', className)}>{children}</kbd>
  );
}

/** 10px status dot (design .dot). `className` sets the colour, e.g. "bg-success". */
export function Dot({ className }: { className: string }) {
  return <span aria-hidden className={cx('size-2.5 flex-none rounded-full', className)} />;
}

/** True when a key press belongs to a form control or carries a modifier, so shortcuts must not fire. */
function ignoreKey(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return true;
  const t = e.target;
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT';
}

/**
 * Window-level keyboard shortcuts. `handlers` maps `event.key` (lower-cased, space is ' ') to a callback.
 * The latest handlers are always used, so callers can pass inline closures.
 */
export function useShortcuts(handlers: Record<string, (() => void) | undefined>) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || ignoreKey(e)) return;
      const fn = ref.current[e.key.toLowerCase()];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    // A focused button also activates on Space keyup; swallow it so a shortcut never fires twice.
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ' && ref.current[' '] && !ignoreKey(e)) e.preventDefault();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);
}

/** "mm:ss" for a number of seconds. */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Conic-gradient score ring. */
export function ScoreRing({ percent, size }: { percent: number; size: number }) {
  const inner = size - 18;
  return (
    <div role="img" aria-label={`${percent}% correct`} className="flex-none rounded-full p-[9px]" style={{ width: size, height: size, background: `conic-gradient(var(--color-ink-violet) 0 ${percent}%, var(--color-border) ${percent}% 100%)` }}>
      <div className="flex items-center justify-center rounded-full bg-white font-extrabold text-heading" style={{ width: inner, height: inner, fontSize: size < 100 ? 17 : 26 }}>
        {percent}%
      </div>
    </div>
  );
}

export function WrittenTestCard() {
  return (
    <div className="flex flex-col gap-2.5 rounded-card border border-lavender-border bg-surface-soft p-[22px]">
      <h2 className="text-[15px] font-extrabold text-text">Written test next?</h2>
      <p className="text-sm leading-[1.5] text-body">Practise explaining answers in your own words. The AI checks what you got right and what you missed.</p>
      <Link href="/create" className="text-[14px]">
        Create a written test
      </Link>
    </div>
  );
}
