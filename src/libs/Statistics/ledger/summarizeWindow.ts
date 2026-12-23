import type {WeekStart} from '@libs/Statistics/types';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import {countDays, DAYS_PER_WEEK, weekdayOf} from './dayNumber';
import {getDayStep, getEmptyStepTotals, isAlcoholFree} from './dayStep';
import getDaysInWindow from './getDaysInWindow';
import type {
  DayNumber,
  DayRecord,
  DayRun,
  DayWindow,
  DrinkShare,
  DrinkTotal,
  Ledger,
  Weekday,
  WeekdayTotal,
  WindowOptions,
  WindowSummary,
} from './types';

/** The days of the window that say something: from the first logged day to today. */
function getTrackedWindow(
  ledger: Ledger,
  window: DayWindow,
  today: DayNumber,
): DayWindow {
  return {
    start: Math.max(window.start, ledger.firstDay ?? Infinity),
    end: Math.min(window.end, today),
  };
}

/**
 * The longest stretch without a drink.
 *
 * @param drinkingDays The days in between, oldest first
 */
function findLongestRun(
  tracked: DayWindow,
  drinkingDays: readonly DayRecord[],
): DayRun | undefined {
  let longest: DayRun | undefined;
  let start = tracked.start;
  const closeRun = (end: DayNumber) => {
    const length = countDays({start, end});
    if (length > 0 && length >= (longest?.length ?? 0)) {
      longest = {start, end, length};
    }
  };
  drinkingDays.forEach(({day}) => {
    closeRun(day - 1);
    start = day + 1;
  });
  closeRun(tracked.end);
  return longest;
}

function totalByWeekday(
  tracked: DayWindow,
  trackedRecords: readonly DayRecord[],
  weekStart: WeekStart,
): WeekdayTotal[] {
  const units = new Array<number>(DAYS_PER_WEEK).fill(0);
  trackedRecords.forEach(record => {
    units[weekdayOf(record.day)] += record.units;
  });
  const trackedDays = countDays(tracked);
  return units.map((_, index) => {
    const weekday = ((weekStart + index) % DAYS_PER_WEEK) as Weekday;
    const daysUntilFirst = trackedDays
      ? (weekday - weekdayOf(tracked.start) + DAYS_PER_WEEK) % DAYS_PER_WEEK
      : 0;
    const days = Math.ceil(
      Math.max(0, trackedDays - daysUntilFirst) / DAYS_PER_WEEK,
    );
    return {
      weekday,
      units: units[weekday],
      days,
      average: days > 0 ? units[weekday] / days : 0,
    };
  });
}

function shareByDrink(
  days: readonly DayRecord[],
  totalUnits: number,
): DrinkShare[] {
  const totals = new Map<DrinkKey, DrinkTotal>();
  for (const day of days) {
    for (const session of day.sessions) {
      for (const {key, units, drinks} of session.byDrink) {
        const total = totals.get(key) ?? {key, units: 0, drinks: 0};
        total.units += units;
        total.drinks += drinks;
        totals.set(key, total);
      }
    }
  }
  return [...totals.values()]
    .map(total => ({
      ...total,
      share: totalUnits > 0 ? total.units / totalUnits : 0,
    }))
    .sort((a, b) => b.units - a.units || b.drinks - a.drinks);
}

/** Every figure the cards show for one window. */
function summarizeWindow(
  ledger: Ledger,
  window: DayWindow,
  {limits, weekStart, today}: WindowOptions,
): WindowSummary {
  const days = getDaysInWindow(ledger, window);
  const tracked = getTrackedWindow(ledger, window, today);
  const trackedDays = countDays(tracked);
  const trackedRecords = days.filter(day => day.day <= today);
  const daysByStep = getEmptyStepTotals();
  // The days with no record: nothing logged, so alcohol-free.
  daysByStep[0] = trackedDays - trackedRecords.length;
  trackedRecords.forEach(day => {
    daysByStep[getDayStep(day, limits)] += 1;
  });

  let units = 0;
  let sdu = 0;
  let drinks = 0;
  let sessions = 0;
  let biggestDay: DayRecord | undefined;
  days.forEach(day => {
    units += day.units;
    sdu += day.sdu;
    drinks += day.drinks;
    sessions += day.sessions.length;
    if (day.units > 0 && day.units >= (biggestDay?.units ?? 0)) {
      biggestDay = day;
    }
  });
  const drinkingDays = days.filter(day => !isAlcoholFree(day));
  const trackedDrinkingDays = drinkingDays.filter(day => day.day <= today);

  return {
    units,
    sdu,
    drinks,
    sessions,
    drinkingDays: drinkingDays.length,
    trackedDays,
    alcoholFreeDays: trackedDays - trackedDrinkingDays.length,
    unitsPerDrinkingDay:
      drinkingDays.length > 0 ? units / drinkingDays.length : 0,
    biggestDay,
    longestAlcoholFreeRun: findLongestRun(tracked, trackedDrinkingDays),
    daysByStep,
    unitsByWeekday: totalByWeekday(tracked, trackedRecords, weekStart),
    byDrink: shareByDrink(days, units),
  };
}

export default summarizeWindow;
