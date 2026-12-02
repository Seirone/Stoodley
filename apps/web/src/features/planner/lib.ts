import { DEMO_NOW, isDemo } from '@/lib/demo';

export { accent, ACCENTS, KIND_LABEL, studySetHref, type Accent } from '@/lib/styles';

/* ---------- dates ---------- */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const pad = (n: number) => String(n).padStart(2, '0');

/** "Today" for the app (fixed in demo mode so screenshots are stable). */
export function appNow(): Date {
  return isDemo ? new Date(DEMO_NOW) : new Date();
}

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDay(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() + n);
  return r;
}

/** Monday of the week containing d. */
export function weekStart(d: Date): Date {
  return addDays(d, -((d.getDay() + 6) % 7));
}

export const monthLong = (m0: number) => MONTHS[m0];
export const monthShort = (m0: number) => MONTHS[m0].slice(0, 3);
export const weekdayLong = (d: Date) => DAYS[d.getDay()];
export const weekdayShort = (d: Date) => DAYS[d.getDay()].slice(0, 3);

/** "Tuesday, December 1". */
export function longDate(key: string): string {
  const d = parseDay(key);
  return `${weekdayLong(d)}, ${monthLong(d.getMonth())} ${d.getDate()}`;
}

/** "Thu, Dec 10 · 2:00 PM" (time omitted when the exam has none). */
export function examWhen(startsAt: string, hasTime: boolean): string {
  const d = new Date(startsAt);
  const date = `${weekdayShort(d)}, ${monthShort(d.getMonth())} ${d.getDate()}`;
  if (!hasTime) return date;
  const h = d.getHours();
  return `${date} · ${h % 12 === 0 ? 12 : h % 12}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Whole calendar days from `today` (YYYY-MM-DD) to the date of `startsAt`. */
export function daysUntil(today: string, startsAt: string): number {
  const t = parseDay(today);
  const e = new Date(startsAt);
  return Math.max(0, Math.round((Date.UTC(e.getFullYear(), e.getMonth(), e.getDate()) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 86_400_000));
}

/** "16:00:00" -> "4:00 PM". */
export function timeLabel(t: string | null | undefined): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** 90 -> "1 h 30 m", 45 -> "45 m". */
export function minutesLabel(total: number): string {
  const m = Math.max(0, Math.round(total));
  if (m < 60) return `${m} m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h} h` : `${h} h ${r} m`;
}

/** 400 -> "6h 40m" (compact, no spaces). */
export function hoursLabel(total: number): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return r === 0 ? `${h}h` : `${h}h${r}m`;
}

/** Mastery arrives as 0..1 or 0..100; normalise to 0..1. */
export function unitValue(v: number): number {
  return v > 1 ? Math.min(1, v / 100) : Math.max(0, v);
}
