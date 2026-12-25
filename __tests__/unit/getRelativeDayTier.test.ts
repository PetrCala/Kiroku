import getRelativeDayTier from '@libs/getRelativeDayTier';
import type {DateString} from '@src/types/onyx/OnyxCommon';

const getTier = (day: string, today: string) =>
  getRelativeDayTier(day as DateString, today as DateString);

describe('getRelativeDayTier', () => {
  describe('day tiers use calendar days', () => {
    test('same calendar day → today', () => {
      expect(getTier('2026-07-02', '2026-07-02')).toEqual({
        unit: 'today',
      });
    });

    test('previous calendar day → yesterday', () => {
      expect(getTier('2026-07-01', '2026-07-02')).toEqual({
        unit: 'yesterday',
      });
    });

    test('two calendar days back → 2 days ago', () => {
      expect(getTier('2026-06-30', '2026-07-02')).toEqual({
        unit: 'days',
        count: 2,
      });
    });
  });

  describe('calendar-boundary crossings stay in the finer tier', () => {
    test('Jun 29 viewed on Jul 2 → 3 days ago, NOT 1 month ago', () => {
      // Regression: differenceInCalendarMonths reported 1 here because the
      // month index changed, even though only 3 days had passed.
      expect(getTier('2026-06-29', '2026-07-02')).toEqual({
        unit: 'days',
        count: 3,
      });
    });

    test('Dec 31 viewed on Jan 1 → yesterday, NOT 1 year ago', () => {
      expect(getTier('2025-12-31', '2026-01-01')).toEqual({
        unit: 'yesterday',
      });
    });

    test('30 days across a month boundary, a day short of a month → 30 days ago', () => {
      expect(getTier('2026-07-03', '2026-08-02')).toEqual({
        unit: 'days',
        count: 30,
      });
    });
  });

  describe('months tier starts after a full month', () => {
    test('the same date a month later → 1 month ago', () => {
      expect(getTier('2026-06-02', '2026-07-02')).toEqual({
        unit: 'months',
        count: 1,
      });
    });

    test('a full month plus a day → 1 month ago', () => {
      expect(getTier('2026-06-01', '2026-07-02')).toEqual({
        unit: 'months',
        count: 1,
      });
    });

    test('~5 weeks → 1 month ago, NOT 2 months ago', () => {
      // Regression: May 30 → Jul 2 crossed two month indexes (May→Jun→Jul) and
      // showed "2 months ago" after only 33 days.
      expect(getTier('2026-05-30', '2026-07-02')).toEqual({
        unit: 'months',
        count: 1,
      });
    });

    test('11 full months → 11 months ago, not yet a year', () => {
      expect(getTier('2025-07-10', '2026-07-02')).toEqual({
        unit: 'months',
        count: 11,
      });
    });
  });

  describe('years tier starts after a full year', () => {
    test('exactly one year → 1 year ago', () => {
      expect(getTier('2025-07-02', '2026-07-02')).toEqual({
        unit: 'years',
        count: 1,
      });
    });

    test('18 months → 1 year ago (full years, no rounding up)', () => {
      expect(getTier('2025-01-02', '2026-07-02')).toEqual({
        unit: 'years',
        count: 1,
      });
    });
  });

  test('a day after today, in a timezone further east, falls back to today', () => {
    const tier = getTier('2026-07-03', '2026-07-02');
    expect(tier).toEqual({unit: 'today'});
  });
});
