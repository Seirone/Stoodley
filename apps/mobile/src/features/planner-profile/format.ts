import { DEMO_NOW, isDemo } from '@/lib/demo';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "Today" for the app (fixed in demo mode so screenshots are stable). */
export function now(): Date {
  return isDemo ? new Date(DEMO_NOW) : new Date();
}

export function monthName(month: number): string {
  return MONTHS[month - 1] ?? '';
}

/** "Tue, Dec 1" for a YYYY-MM-DD key. */
export function dayLabel(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${DAYS[date.getDay()]}, ${MONTHS[m - 1].slice(0, 3)} ${d}`;
}

/** "Jan 12, 2027". */
export function dateLabel(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()}`;
}

/** "16:00:00" -> "4:00 PM". */
export function timeLabel(t: string | null | undefined): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** 90 -> "1 h 30 m", 45 -> "45 m". */
export function minutesLabel(total: number): string {
  const m = Math.max(0, Math.round(total));
  if (m < 60) return `${m} m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h} h` : `${h} h ${r} m`;
}

/** Whole days between two local dates (b - a). */
export function daysBetween(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}

/** Mastery arrives as 0..1 or 0..100; normalise to 0..1. */
export function unitValue(v: number): number {
  return v > 1 ? Math.min(1, v / 100) : Math.max(0, v);
}
