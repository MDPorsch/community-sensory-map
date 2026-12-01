// Calendar-date helpers. All "dates" are strict ISO YYYY-MM-DD strings (no time, no zone).
// "Today" is always the *city* local date, computed from an injectable clock (spec 01-product).
import type { TimeBand } from './framework.ts';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface YMD {
  y: number;
  m: number;
  d: number;
}

/** Strict parse with round-trip check (rejects 2026-02-30, 2026-13-01, 2026-1-1, whitespace). */
export function parseIsoDate(s: unknown): YMD | null {
  if (typeof s !== 'string') return null;
  const m = ISO_DATE.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2999) return null;
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}

export function isValidIsoDate(s: unknown): s is string {
  return parseIsoDate(s) !== null;
}

function toEpochDays(s: string): number {
  const p = parseIsoDate(s);
  if (!p) throw new RangeError('invalid ISO date');
  return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 86_400_000);
}

function fromEpochDays(days: number): string {
  const t = new Date(days * 86_400_000);
  const y = String(t.getUTCFullYear()).padStart(4, '0');
  const m = String(t.getUTCMonth() + 1).padStart(2, '0');
  const d = String(t.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: string, n: number): string {
  return fromEpochDays(toEpochDays(date) + n);
}

/** Whole days from a to b (positive when b is later). */
export function daysBetween(a: string, b: string): number {
  return toEpochDays(b) - toEpochDays(a);
}

export function compareDates(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0; // ISO strings sort chronologically
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
/** Day of week is derived from the date, never stored or asked for. */
export function dayOfWeek(date: string): (typeof WEEKDAYS)[number] {
  // 1970-01-01 was a Thursday.
  const idx = (((toEpochDays(date) + 4) % 7) + 7) % 7;
  return WEEKDAYS[idx] as (typeof WEEKDAYS)[number];
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export interface LocalParts {
  date: string;
  hour: number;
  minute: number;
}

/** City-local calendar date and clock time for an instant (Intl parts, not string slicing). */
export function localPartsInZone(now: Date, timeZone: string): LocalParts {
  const parts = formatterFor(timeZone).formatToParts(now);
  const get = (type: string): string => {
    const p = parts.find((x) => x.type === type);
    if (!p) throw new Error(`Intl parts missing ${type}`);
    return p.value;
  };
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')),
    minute: Number(get('minute')),
  };
}

export function localDateInZone(now: Date, timeZone: string): string {
  return localPartsInZone(now, timeZone).date;
}

/** Time bands (spec 01): morning <11:00, midday 11:00-13:59, afternoon 14:00-16:59, evening 17:00-19:59, late >=20:00. */
export function timeBandForLocalTime(hour: number, minute = 0): Exclude<TimeBand, 'unknown'> {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new RangeError('invalid local time');
  }
  const minutes = hour * 60 + minute;
  if (minutes < 11 * 60) return 'morning';
  if (minutes < 14 * 60) return 'midday';
  if (minutes < 17 * 60) return 'afternoon';
  if (minutes < 20 * 60) return 'evening';
  return 'late';
}

/** Inclusive summary window start: [today - days, today] (spec 03). */
export function windowStart(today: string, days: number): string {
  return addDays(today, -days);
}

export function isInWindow(date: string, today: string, days: number): boolean {
  return date >= windowStart(today, days) && date <= today;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "12 Nov 2026" from an ISO date or timestamp; "not recorded" when there is none. For staff screens (not locale-dependent). */
export function displayDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${Number(m[3])} ${MONTH_NAMES[Number(m[2]) - 1] ?? ''} ${m[1]}` : 'not recorded';
}
