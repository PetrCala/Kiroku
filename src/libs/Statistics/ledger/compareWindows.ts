import type {Change, Comparison, Driver, Trend, WindowSummary} from './types';

/** A change in units smaller than either of these is "about the same". */
const SAME_UNITS = 1;
const SAME_PART = 0.1;

/**
 * Far more than the rounding of a sum of drinks, and far less than any drink.
 * Without it 13.2 units after 12, which is 10% more, came out a hair under.
 */
const ROUNDING = 1e-9;

/** Figures are shown with one decimal, so a smaller change can't be seen. */
const SMALLEST_SHOWN = 0.05;

/** The part of the change from which one half is named as the reason. */
const NAMED_PART = 2 / 3;

function getTrend(difference: number, isSame: boolean): Trend {
  if (isSame || difference === 0) {
    return 'same';
  }
  return difference > 0 ? 'more' : 'fewer';
}

function compareUnits(now: number, before: number): Change {
  const difference = now - before;
  const smallestNamed = Math.max(SAME_UNITS, before * SAME_PART);
  return {
    difference,
    trend: getTrend(
      difference,
      Math.abs(difference) < smallestNamed - ROUNDING,
    ),
  };
}

function compareFigure(now: number, before: number): Change {
  const difference = now - before;
  return {
    difference,
    trend: getTrend(difference, Math.abs(difference) < SMALLEST_SHOWN),
  };
}

/**
 * Units are days times units a day, so their logarithms add up:
 * `ln(U/U0) = ln(D/D0) + ln(A/A0)`. Each half's part of that sum is its part
 * in the change.
 */
function findDriver(
  now: WindowSummary,
  before: WindowSummary,
  changes: Omit<Comparison, 'driver'>,
): Driver {
  if (now.units <= 0 || before.units <= 0) {
    return 'none';
  }
  const daysTrend = changes.drinkingDays.trend;
  const amountTrend = changes.unitsPerDrinkingDay.trend;
  // Before "about the same": more days with less on each is worth saying most
  // of all when the total didn't move.
  if (
    daysTrend !== 'same' &&
    amountTrend !== 'same' &&
    daysTrend !== amountTrend
  ) {
    return 'opposite';
  }
  if (changes.units.trend === 'same') {
    return 'none';
  }
  const days = Math.abs(Math.log(now.drinkingDays / before.drinkingDays));
  const amount = Math.abs(
    Math.log(now.unitsPerDrinkingDay / before.unitsPerDrinkingDay),
  );
  const daysPart = days / (days + amount);
  if (daysPart >= NAMED_PART) {
    return 'days';
  }
  return 1 - daysPart >= NAMED_PART ? 'amount' : 'both';
}

/** What changed between two windows, and what the change came from. */
function compareWindows(
  current: WindowSummary,
  before: WindowSummary,
): Comparison {
  const changes = {
    units: compareUnits(current.units, before.units),
    drinkingDays: compareFigure(current.drinkingDays, before.drinkingDays),
    unitsPerDrinkingDay: compareFigure(
      current.unitsPerDrinkingDay,
      before.unitsPerDrinkingDay,
    ),
  };
  return {...changes, driver: findDriver(current, before, changes)};
}

export default compareWindows;
