import {compareWindows} from '@libs/Statistics/ledger';
import type {WindowSummary} from '@libs/Statistics/ledger';

function makeSummary(drinkingDays: number, unitsPerDrinkingDay: number) {
  return {
    units: drinkingDays * unitsPerDrinkingDay,
    drinkingDays,
    unitsPerDrinkingDay,
  } as WindowSummary;
}

function compare(
  now: [days: number, amount: number],
  before: [days: number, amount: number],
) {
  return compareWindows(makeSummary(...now), makeSummary(...before));
}

describe('compareWindows', () => {
  it('gives each figure its own change', () => {
    const {units, drinkingDays, unitsPerDrinkingDay} = compare(
      [9, 4.5],
      [11, 4],
    );
    expect(units).toEqual({difference: -3.5, trend: 'same'});
    expect(drinkingDays).toEqual({difference: -2, trend: 'fewer'});
    expect(unitsPerDrinkingDay).toEqual({difference: 0.5, trend: 'more'});
  });

  it.each([
    // Under one unit
    [1, 1.9, 1, 1, 'same'],
    [1, 2, 1, 1, 'more'],
    [0, 0, 1, 0.5, 'same'],
    // Under 10% of the earlier figure
    [10, 4.6, 10, 5, 'same'],
    [10, 4.5, 10, 5, 'fewer'],
    [10, 5.5, 10, 5, 'more'],
    // Exactly at either limit, where the sums fall a hair short of it
    [22, 0.6, 20, 0.6, 'more'],
    [9, 1.1, 11, 1, 'fewer'],
    [1, 3.3, 1, 2.3, 'more'],
    // Nothing on one side
    [0, 0, 10, 5, 'fewer'],
    [10, 5, 0, 0, 'more'],
    [0, 0, 0, 0, 'same'],
  ])('%d x %d units against %d x %d is %s', (d, a, d0, a0, trend) => {
    expect(compare([d, a], [d0, a0]).units.trend).toBe(trend);
  });

  it('takes a change that rounds to nothing for none in the halves', () => {
    expect(compare([10, 5.04], [10, 5]).unitsPerDrinkingDay.trend).toBe('same');
    expect(compare([10, 5.06], [10, 5]).unitsPerDrinkingDay.trend).toBe('more');
    expect(compare([11, 5], [10, 5]).drinkingDays.trend).toBe('more');
  });

  it.each([
    ['days', [5, 5], [10, 5]],
    ['amount', [10, 2], [10, 5]],
    // ln 2 is exactly two thirds of ln 2 + ln √2, give or take a rounding.
    ['days', [20, 5 * 1.41], [10, 5]],
    ['both', [20, 5 * 1.42], [10, 5]],
    ['amount', [14, 10], [10, 5]],
    ['both', [15, 10], [10, 5]],
    ['opposite', [20, 4], [10, 5]],
    ['opposite', [5, 9], [10, 5]],
    // They cancel out: the total is about the same, the way there isn't.
    ['opposite', [20, 2.5], [10, 5]],
    // About the same with nothing to explain
    ['none', [10, 5.2], [10, 5]],
    ['none', [10, 5], [10, 5]],
    // No units on one side, so no halves to compare
    ['none', [0, 0], [10, 5]],
    ['none', [10, 5], [0, 0]],
    ['none', [1, 0], [10, 5]],
  ] as Array<[string, [number, number], [number, number]]>)(
    'names %s for %p after %p',
    (driver, now, before) => {
      expect(compare(now, before).driver).toBe(driver);
    },
  );
});
