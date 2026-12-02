import { DEMO_NOW, isDemo } from '@/lib/demo';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Now" for relative labels: the fixed demo date in demo mode. */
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
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** Whole days from today (calendar days) to the date; negative once past. */
export function daysUntil(iso: string): number {
  const n = now();
  const a = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  const d = new Date(iso);
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((b - a) / 86400000);
}

/** Hours left in the current day-count (the "04 HOURS" tile). */
export function hoursPart(iso: string): number {
  const ms = new Date(iso).getTime() - now().getTime();
  if (ms <= 0) return 0;
  return Math.floor((ms % 86400000) / 3600000);
}

export function daysLabel(days: number): string {
  if (days < 0) return 'Done';
  if (days === 0) return 'Today';
  return days === 1 ? '1 day' : `${days} days`;
}

/** "Today", "Yesterday" or "Nov 26". */
export function relativeDate(iso: string): string {
  const diff = -daysUntil(iso);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return formatShortDate(iso);
}

/** "9:12" or "1:02:03" */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/**
 * Parses what a learner types into a date field: "2026-12-14", "Dec 14", "Mon, Dec 14". Returns null when it is
 * not a date. Dates without a year use the current year (next year when that date has already passed).
 */
export function parseDateText(text: string): { y: number; m: number; d: number } | null {
  const t = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (iso) return validDate(+iso[1], +iso[2] - 1, +iso[3]);
  const named = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\s*$/.exec(t);
  if (!named) return null;
  const m = MONTHS.findIndex((x) => x.toLowerCase() === named[1].toLowerCase());
  if (m < 0) return null;
  const n = now();
  let y = named[3] ? +named[3] : n.getFullYear();
  if (!named[3] && new Date(y, m, +named[2]).getTime() < new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()) y += 1;
  return validDate(y, m, +named[2]);
}

function validDate(y: number, m: number, d: number) {
  const dt = new Date(y, m, d);
  return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d ? { y, m, d } : null;
}

/** Parses "9:00 AM", "9 am", "14:30". Returns minutes since midnight or null. */
export function parseTimeText(text: string): number | null {
  const t = /^(\d{1,2})(?::(\d{2}))?\s*([ap]m)?$/i.exec(text.trim());
  if (!t) return null;
  let h = +t[1];
  const min = t[2] ? +t[2] : 0;
  if (min > 59) return null;
  if (t[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (t[3].toLowerCase() === 'pm' ? 12 : 0);
  } else if (h > 23) return null;
  return h * 60 + min;
}

/** Splits "BIO 101 · Dr. Alvarez" into code and instructor. */
export function splitCodeInstructor(text: string): { code: string | null; instructor: string | null } {
  const [code, ...rest] = text.split('·');
  const c = code.trim();
  const i = rest.join('·').trim();
  return { code: c || null, instructor: i || null };
}

export function joinCodeInstructor(code: string | null, instructor: string | null): string {
  return [code, instructor].filter(Boolean).join(' · ');
}
