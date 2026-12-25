/**
 * @jest-environment node
 */

import {endOfDay, format, parseISO, startOfDay} from 'date-fns';
import shiftRange from '@libs/Statistics/trends/shiftRange';
import type {Range} from '@components/StatsContextProvider/types';

/** Whole days on this device's clock, as the pickers and presets give them. */
function makeRange(start: string, end: string): Range {
  return {
    start: startOfDay(parseISO(start)),
    end: endOfDay(parseISO(end)),
    preset: 'Custom',
    offset: 0,
    isPageable: false,
    canGoPrev: false,
    canGoNext: false,
    isLatest: true,
  };
}

const shiftedDays = (
  start: string,
  end: string,
  comparison: 'previous-period' | 'previous-year',
) => {
  const shifted = shiftRange(makeRange(start, end), comparison);
  return (
    shifted && [
      format(shifted.start, 'yyyy-MM-dd'),
      format(shifted.end, 'yyyy-MM-dd'),
    ]
  );
};

describe('shiftRange', () => {
  test('returns null for comparison=none', () => {
    expect(
      shiftRange(makeRange('2026-01-01', '2026-01-31'), 'none'),
    ).toBeNull();
  });

  test.each([
    ['a month', '2026-04-01', '2026-04-30', '2026-03-02', '2026-03-31'],
    ['one day', '2026-05-15', '2026-05-15', '2026-05-14', '2026-05-14'],
    // The clocks change in between in New York (8 March), in Europe (29 March)
    // and in Santiago (5 April), also at midnight.
    ['a spring', '2026-03-20', '2026-04-20', '2026-02-16', '2026-03-19'],
    ['a week after', '2026-03-30', '2026-04-05', '2026-03-23', '2026-03-29'],
    // And in Santiago again (6 September), where that day starts at 01:00.
    ['September', '2026-09-06', '2026-09-12', '2026-08-30', '2026-09-05'],
    ['its days', '2026-09-07', '2026-09-07', '2026-09-06', '2026-09-06'],
  ])(
    'previous-period is as many whole days right before: %s',
    (_name, start, end, previousStart, previousEnd) => {
      expect(shiftedDays(start, end, 'previous-period')).toEqual([
        previousStart,
        previousEnd,
      ]);
    },
  );

  test('previous-period covers its days whole, up to the range', () => {
    const range = makeRange('2026-04-01', '2026-04-30');
    const shifted = shiftRange(range, 'previous-period');
    expect(shifted?.end.getTime()).toBe(range.start.getTime() - 1);
    expect(shifted?.start).toEqual(new Date(2026, 2, 2));
  });

  test('previous-year subtracts exactly one calendar year', () => {
    expect(shiftedDays('2026-05-15', '2026-06-15', 'previous-year')).toEqual([
      '2025-05-15',
      '2025-06-15',
    ]);
  });

  test('previous-year on Feb 29 rolls back to Feb 28', () => {
    expect(shiftedDays('2024-02-29', '2024-02-29', 'previous-year')).toEqual([
      '2023-02-28',
      '2023-02-28',
    ]);
  });
});
