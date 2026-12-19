// Date helpers. Weeks start on Monday; weekday index 0 = Monday … 6 = Sunday.

export const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
export const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export const DAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
export const DAYS_SHORT = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'];
export const DAYS_LETTER = ['M', 'T', 'O', 'T', 'F', 'L', 'S'];

const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD in local time. */
export function iso(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse YYYY-MM-DD as a local date at midnight. */
export function fromIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return r;
}

export function addIsoDays(s: string, n: number): string {
  return iso(addDays(fromIso(s), n));
}

/** 0 = Monday … 6 = Sunday */
export function weekday(d: Date): number {
  return (d.getDay() + 6) % 7;
}

export function startOfWeek(d: Date): Date {
  return addDays(d, -weekday(d));
}

export function todayIso(): string {
  return iso(new Date());
}

/** Whole days from a to b (b - a), both YYYY-MM-DD. */
export function daysBetween(a: string, b: string): number {
  const ms = fromIso(b).getTime() - fromIso(a).getTime();
  return Math.round(ms / 86400000);
}

/** ISO 8601 week number. */
export function weekNumber(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7);
}

export function minutesToHHMM(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function hhmmToMinutes(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'God natt';
  if (h < 10) return 'God morgon';
  if (h < 13) return 'God förmiddag';
  if (h < 18) return 'God eftermiddag';
  return 'God kväll';
}

/** "tis 15" */
export function shortDay(s: string): string {
  const d = fromIso(s);
  return `${DAYS_SHORT[weekday(d)]} ${d.getDate()}`;
}

/** "19 dec" */
export function shortDate(s: string): string {
  const d = fromIso(s);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export function daysInYear(y: number): number {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
}

export function dayOfYear(d: Date): number {
  return daysBetween(`${d.getFullYear()}-01-01`, iso(d)) + 1;
}

export function monthKey(s: string): string {
  return s.slice(0, 7);
}
