import { DEMO_NOW, isDemo } from '@/lib/demo';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today" for relative labels: the fixed demo date in demo mode. */
export function now(): Date {
  return isDemo ? DEMO_NOW : new Date();
}

/** "Mon, Dec 14" */
export function formatExamDate(iso: string): string {
  const d = new Date(iso);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** "Dec 14" */
export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** "9:00 AM" */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** Calendar days from today to the date (negative once past). */
export function daysUntil(iso: string): number {
  const n = now();
  const a = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  const d = new Date(iso);
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - a) / 86_400_000);
}

/** Hours left beyond whole days (the "04 HOURS" tile). */
export function hoursPart(iso: string): number {
  const ms = new Date(iso).getTime() - now().getTime();
  return ms <= 0 ? 0 : Math.floor((ms % 86_400_000) / 3_600_000);
}

/** "Today" or "Nov 26". */
export function relativeDate(iso: string): string {
  const diff = -daysUntil(iso);
  if (diff <= 0) return 'Today';
  return formatShortDate(iso);
}

/** 552 -> "9:12" */
export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${m}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
}

/** Progress values may arrive as 0..1 or 0..100. */
export function unit(v: number): number {
  return Math.max(0, Math.min(1, v > 1 ? v / 100 : v));
}
