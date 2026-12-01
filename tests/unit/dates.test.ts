// Covers: D01 (impossible/future dates, timezone boundaries), D03 (365-day window boundaries), D08 (day derivation).
import { describe, expect, it } from 'vitest';
import {
  addDays, compareDates, dayOfWeek, daysBetween, isInWindow, isValidIsoDate, isValidTimeZone,
  localDateInZone, localPartsInZone, parseIsoDate, timeBandForLocalTime, windowStart,
} from '../../packages/shared/src/dates.ts';

describe('strict ISO date parsing', () => {
  it.each(['2026-11-30', '2028-02-29', '2026-01-01', '2026-12-31'])('accepts %s', (s) => {
    expect(isValidIsoDate(s)).toBe(true);
  });
  it.each([
    '2026-02-30', '2026-02-29', '2026-13-01', '2026-00-10', '2026-11-31', '2026-1-1', '20261130',
    ' 2026-11-30', '2026-11-30 ', '2026-11-30T00:00:00Z', '', 'not a date', '0000-01-01',
  ])('rejects %j', (s) => {
    expect(isValidIsoDate(s)).toBe(false);
  });
  it.each([null, undefined, 20261130, {}, []])('rejects non-string %j', (v) => {
    expect(parseIsoDate(v)).toBeNull();
  });
});

describe('date arithmetic', () => {
  it('adds days across month, year and leap boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-11-30', -365)).toBe('2025-11-30');
  });
  it('computes day differences and ordering', () => {
    expect(daysBetween('2026-11-20', '2026-11-30')).toBe(10);
    expect(daysBetween('2026-11-30', '2026-11-20')).toBe(-10);
    expect(compareDates('2026-01-01', '2026-01-02')).toBe(-1);
    expect(compareDates('2026-01-02', '2026-01-02')).toBe(0);
  });
  it('derives the weekday from the date', () => {
    expect(dayOfWeek('2026-11-30')).toBe('Monday');
    expect(dayOfWeek('2026-11-29')).toBe('Sunday');
    expect(dayOfWeek('1970-01-01')).toBe('Thursday');
  });
});

describe('365-day summary window is inclusive on both ends', () => {
  const today = '2026-11-30';
  it('starts 365 days back', () => expect(windowStart(today, 365)).toBe('2025-11-30'));
  it('includes today and the first day', () => {
    expect(isInWindow('2026-11-30', today, 365)).toBe(true);
    expect(isInWindow('2025-11-30', today, 365)).toBe(true);
  });
  it('excludes the day before the window and any future date', () => {
    expect(isInWindow('2025-11-29', today, 365)).toBe(false);
    expect(isInWindow('2026-12-01', today, 365)).toBe(false);
  });
});

describe('city-local date from an instant (Intl parts)', () => {
  const instant = new Date('2026-11-30T23:30:00Z');
  it('London is still the 30th', () => expect(localDateInZone(instant, 'Europe/London')).toBe('2026-11-30'));
  it('Auckland (UTC+13 in summer) is already 1 December', () => expect(localDateInZone(instant, 'Pacific/Auckland')).toBe('2026-12-01'));
  it('Los Angeles is still the 30th', () => expect(localDateInZone(instant, 'America/Los_Angeles')).toBe('2026-11-30'));
  it('Los Angeles early UTC morning is the previous day', () => {
    expect(localDateInZone(new Date('2026-11-30T05:00:00Z'), 'America/Los_Angeles')).toBe('2026-11-29');
  });
  it('handles the spring-forward transition (London 29 Mar 2026, 01:30Z is 02:30 BST)', () => {
    const p = localPartsInZone(new Date('2026-03-29T01:30:00Z'), 'Europe/London');
    expect(p).toEqual({ date: '2026-03-29', hour: 2, minute: 30 });
  });
  it('midnight local is hour 0, not 24', () => {
    const p = localPartsInZone(new Date('2026-06-30T23:00:00Z'), 'Europe/London'); // 00:00 BST on 1 July
    expect(p).toEqual({ date: '2026-07-01', hour: 0, minute: 0 });
  });
  it('validates time zone names', () => {
    expect(isValidTimeZone('Europe/London')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone(5)).toBe(false);
  });
});

describe('time bands (spec 01)', () => {
  it.each([
    [0, 0, 'morning'], [10, 59, 'morning'], [11, 0, 'midday'], [13, 59, 'midday'], [14, 0, 'afternoon'],
    [16, 59, 'afternoon'], [17, 0, 'evening'], [19, 59, 'evening'], [20, 0, 'late'], [23, 59, 'late'],
  ] as const)('%i:%i is %s', (h, m, band) => {
    expect(timeBandForLocalTime(h, m)).toBe(band);
  });
  it('rejects impossible times', () => {
    expect(() => timeBandForLocalTime(24, 0)).toThrow(RangeError);
    expect(() => timeBandForLocalTime(10, 60)).toThrow(RangeError);
    expect(() => timeBandForLocalTime(1.5, 0)).toThrow(RangeError);
  });
});
