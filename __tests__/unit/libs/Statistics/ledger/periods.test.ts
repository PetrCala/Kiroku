/* eslint-disable @typescript-eslint/naming-convention -- the keys are dates, colour steps and hours */

import {
  countDays,
  getPeriod,
  getReference,
  listPeriods,
  toDayKey,
  toDayNumber,
  weekdayOf,
} from '@libs/Statistics/ledger';
import type {
  DayWindow,
  PeriodKind,
  PeriodOptions,
  ReferenceKind,
} from '@libs/Statistics/ledger';
import type {WeekStart} from '@libs/Statistics/types';
import {makeHistory, makeLedger} from '../../../../utils/ledgerSessions';

const write = ({start, end}: DayWindow) =>
  `${toDayKey(start)} ${toDayKey(end)}`;

/** On Wednesday 23 December 2026, logging since 2020, unless told otherwise. */
function makeOptions(
  today = '2026-12-23',
  firstDay: string | undefined = '2020-01-01',
  weekStart: WeekStart = 1,
): PeriodOptions {
  return {
    today: toDayNumber(today),
    firstDay: firstDay ? toDayNumber(firstDay) : undefined,
    weekStart,
  };
}

describe('getPeriod', () => {
  it.each([
    ['week', 0, '2026-12-21 2026-12-27', 'day'],
    ['week', -1, '2026-12-14 2026-12-20', 'day'],
    ['month', 0, '2026-12-01 2026-12-31', 'day'],
    ['month', -10, '2026-02-01 2026-02-28', 'day'],
    ['month', -34, '2024-02-01 2024-02-29', 'day'],
    ['halfYear', 0, '2026-06-29 2026-12-27', 'week'],
    ['halfYear', -1, '2025-12-29 2026-06-28', 'week'],
    ['year', 0, '2026-01-01 2026-12-31', 'month'],
    ['year', -2, '2024-01-01 2024-12-31', 'month'],
  ] as Array<[PeriodKind, number, string, string]>)(
    '%s %d is %s',
    (kind, offset, window, grain) => {
      const period = getPeriod(kind, offset, makeOptions());
      expect(write(period.window)).toBe(window);
      expect(period).toMatchObject({kind, offset, grain});
      expect(period.isCurrent).toBe(offset === 0);
      expect(period.hasNext).toBe(offset < 0);
      expect(period.elapsed).toEqual({
        start: period.window.start,
        end: Math.min(period.window.end, toDayNumber('2026-12-23')),
      });
    },
  );

  it.each([0, 1, 2, 3, 4, 5, 6] as WeekStart[])(
    'keeps whole weeks that start on %d',
    weekStart => {
      const options = makeOptions('2027-01-01', undefined, weekStart);
      const week = getPeriod('week', 0, options);
      const halfYear = getPeriod('halfYear', 0, options);
      expect(weekdayOf(week.window.start)).toBe(weekStart);
      expect(countDays(week.window)).toBe(7);
      expect(week.window.start).toBeLessThanOrEqual(options.today);
      expect(week.window.end).toBeGreaterThanOrEqual(options.today);
      expect(weekdayOf(halfYear.window.start)).toBe(weekStart);
      expect(countDays(halfYear.window)).toBe(26 * 7);
      expect(halfYear.window.end).toBe(week.window.end);
      expect(getPeriod('halfYear', -1, options).window.end).toBe(
        halfYear.window.start - 1,
      );
    },
  );

  it('ends going back at the period that holds the first session', () => {
    const hasPrevious = (offset: number, firstDay?: string) =>
      getPeriod('month', offset, {
        ...makeOptions(),
        firstDay: firstDay ? toDayNumber(firstDay) : undefined,
      }).hasPrevious;
    expect(hasPrevious(0, '2026-11-30')).toBe(true);
    expect(hasPrevious(-1, '2026-11-30')).toBe(false);
    expect(hasPrevious(0, '2026-12-01')).toBe(false);
    expect(hasPrevious(0)).toBe(false);
  });

  it.each([
    // 36 months are 36 bars, 37 are 13 quarters.
    ['2024-01-15', 'month', '2024-01-01 2026-12-31'],
    ['2023-12-31', 'quarter', '2023-10-01 2026-12-31'],
    ['2017-01-01', 'quarter', '2017-01-01 2026-12-31'],
    ['2016-12-31', 'year', '2016-01-01 2026-12-31'],
    ['2026-12-23', 'month', '2026-12-01 2026-12-31'],
    // Only a session dated in the future
    ['2027-03-01', 'month', '2026-12-01 2026-12-31'],
  ])('shows all since %s by %s', (firstDay, grain, window) => {
    const period = getPeriod('all', 0, makeOptions('2026-12-23', firstDay));
    expect(period.grain).toBe(grain);
    expect(write(period.window)).toBe(window);
    expect(period).toMatchObject({hasPrevious: false, hasNext: false});
  });

  it('shows the current month as all of an empty history', () => {
    const period = getPeriod('all', 0, {
      ...makeOptions(),
      firstDay: undefined,
    });
    expect(write(period.window)).toBe('2026-12-01 2026-12-31');
  });
});

describe('getReference', () => {
  function getWindows(
    kind: PeriodKind,
    offset: number,
    referenceKind: ReferenceKind,
    options = makeOptions(),
  ) {
    const reference = getReference(
      getPeriod(kind, offset, options),
      referenceKind,
      options,
    );
    return reference && [write(reference.comparable), write(reference.window)];
  }

  it.each([
    ['week', 'previous', '2026-12-14 2026-12-16', '2026-12-14 2026-12-20'],
    ['week', 'yearBefore', '2025-12-22 2025-12-24', '2025-12-22 2025-12-28'],
    ['month', 'previous', '2026-11-01 2026-11-23', '2026-11-01 2026-11-30'],
    ['month', 'yearBefore', '2025-12-01 2025-12-23', '2025-12-01 2025-12-31'],
    ['halfYear', 'previous', '2025-12-29 2026-06-24', '2025-12-29 2026-06-28'],
    [
      'halfYear',
      'yearBefore',
      '2025-06-30 2025-12-24',
      '2025-06-30 2025-12-28',
    ],
    ['year', 'previous', '2025-01-01 2025-12-23', '2025-01-01 2025-12-31'],
    ['year', 'yearBefore', '2025-01-01 2025-12-23', '2025-01-01 2025-12-31'],
  ] as Array<[PeriodKind, ReferenceKind, string, string]>)(
    'cuts the %s, %s to the days that have passed',
    (kind, referenceKind, comparable, window) => {
      expect(getWindows(kind, 0, referenceKind)).toEqual([comparable, window]);
    },
  );

  it('compares a past period with a whole one', () => {
    expect(getWindows('month', -1, 'previous')).toEqual([
      '2026-10-01 2026-10-31',
      '2026-10-01 2026-10-31',
    ]);
  });

  it('takes all of an earlier period that is shorter than what has passed', () => {
    expect(
      getWindows('month', 0, 'previous', makeOptions('2026-03-30')),
    ).toEqual(['2026-02-01 2026-02-28', '2026-02-01 2026-02-28']);
    // Day 366 of a leap year against 365 days
    expect(
      getWindows('year', 0, 'previous', makeOptions('2024-12-31')),
    ).toEqual(['2023-01-01 2023-12-31', '2023-01-01 2023-12-31']);
  });

  it('is offered from half of the days on, and says since when', () => {
    const since = (firstDay: string) => {
      const options = makeOptions('2026-12-20', firstDay);
      const reference = getReference(
        getPeriod('month', 0, options),
        'previous',
        options,
      );
      return (
        reference &&
        (reference.coveredFrom ? toDayKey(reference.coveredFrom) : 'whole')
      );
    };
    // Compared with 1 to 20 November.
    expect(since('2026-10-31')).toBe('whole');
    expect(since('2026-11-01')).toBe('whole');
    expect(since('2026-11-02')).toBe('2026-11-02');
    expect(since('2026-11-11')).toBe('2026-11-11');
    expect(since('2026-11-12')).toBeUndefined();
    expect(since('2026-12-05')).toBeUndefined();
  });

  it('has nothing to compare all of the history or an empty one with', () => {
    expect(getWindows('all', 0, 'previous')).toBeUndefined();
    expect(
      getWindows('month', 0, 'previous', {
        ...makeOptions(),
        firstDay: undefined,
      }),
    ).toBeUndefined();
  });
});

describe('listPeriods', () => {
  const options = {today: toDayNumber('2026-12-23'), weekStart: 1 as const};

  it('goes from the current period back to the first logged day', () => {
    const list = listPeriods(
      makeLedger(
        makeHistory({
          '2026-09-30': 2,
          '2026-11-01': 3,
          '2026-11-30': 4,
          '2026-12-05': 0,
        }),
      ),
      'month',
      options,
    );
    expect(
      list.map(({period, units, drinkingDays}) => [
        toDayKey(period.window.start).slice(0, 7),
        units,
        drinkingDays,
      ]),
    ).toEqual([
      ['2026-12', 0, 0],
      ['2026-11', 7, 2],
      ['2026-10', 0, 0],
      ['2026-09', 2, 1],
    ]);
  });

  it('has the current period alone for an empty history and for all', () => {
    expect(listPeriods(makeLedger({}), 'week', options)).toHaveLength(1);
    expect(
      listPeriods(
        makeLedger(makeHistory({'2021-01-01': 1})),
        'all',
        options,
      ).map(({units}) => units),
    ).toEqual([1]);
  });
});
