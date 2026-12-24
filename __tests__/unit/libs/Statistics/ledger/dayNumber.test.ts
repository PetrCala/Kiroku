import {
  countDays,
  countMonths,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear,
  toDayKey,
  toDayNumber,
  weekdayOf,
} from '@libs/Statistics/ledger';
import type {WeekStart} from '@libs/Statistics/types';
import {windowOf} from '../../../../utils/ledgerSessions';

const day = toDayNumber;

describe('dayNumber', () => {
  it('counts days from 1970-01-01, one at a time, leap days and clock changes included', () => {
    expect(day('1970-01-01')).toBe(0);
    expect(day('1969-12-31')).toBe(-1);
    // Every day of a leap and an ordinary year, and back.
    const first = day('2024-01-01');
    for (let i = 0; i < 366 + 365; i++) {
      const date = new Date(Date.UTC(2024, 0, 1 + i));
      expect(toDayKey(first + i)).toBe(date.toISOString().slice(0, 10));
      expect(day(toDayKey(first + i))).toBe(first + i);
      expect(weekdayOf(first + i)).toBe(date.getUTCDay());
    }
    expect(toDayKey(day('2024-02-28') + 1)).toBe('2024-02-29');
    expect(toDayKey(day('2025-02-28') + 1)).toBe('2025-03-01');
  });

  it('gives NaN for something that is not a day', () => {
    expect(day('')).toBeNaN();
    expect(day('yesterday')).toBeNaN();
  });

  it('knows the weekday before 1970 too', () => {
    expect(weekdayOf(day('1969-12-28'))).toBe(0);
    expect(weekdayOf(day('1969-12-27'))).toBe(6);
  });

  it.each([0, 1, 2, 3, 4, 5, 6] as WeekStart[])(
    'starts a week on weekday %d, at most six days back',
    weekStart => {
      for (let i = day('2026-12-20'); i < day('2027-01-10'); i++) {
        const start = startOfWeek(i, weekStart);
        expect(weekdayOf(start)).toBe(weekStart);
        expect(i - start).toBeGreaterThanOrEqual(0);
        expect(i - start).toBeLessThan(7);
      }
    },
  );

  it('steps over months, quarters and years', () => {
    const from = day('2026-12-23');
    expect(toDayKey(startOfMonth(from))).toBe('2026-12-01');
    expect(toDayKey(startOfMonth(from, 1))).toBe('2027-01-01');
    expect(toDayKey(startOfMonth(from, -12))).toBe('2025-12-01');
    expect(toDayKey(startOfQuarter(from))).toBe('2026-10-01');
    expect(toDayKey(startOfQuarter(from, 1))).toBe('2027-01-01');
    expect(toDayKey(startOfYear(from))).toBe('2026-01-01');
    expect(toDayKey(startOfYear(from, -1))).toBe('2025-01-01');
  });

  it('counts the days and the months of a window', () => {
    expect(countDays(windowOf('2024-02-01', '2024-02-29'))).toBe(29);
    expect(countDays(windowOf('2024-02-02', '2024-02-01'))).toBe(0);
    expect(countMonths(windowOf('2026-12-31', '2026-12-31'))).toBe(1);
    expect(countMonths(windowOf('2024-01-31', '2026-12-01'))).toBe(36);
  });
});
