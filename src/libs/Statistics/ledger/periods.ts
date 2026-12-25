import {
  countDays,
  countMonths,
  DAYS_PER_WEEK,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from './dayNumber';
import getDaysInWindow from './getDaysInWindow';
import getGrainWindow from './getGrainWindow';
import {isAlcoholFree} from './dayStep';
import type {
  DayWindow,
  Grain,
  Ledger,
  Period,
  PeriodKind,
  PeriodOptions,
  PeriodTotals,
  Reference,
  ReferenceKind,
} from './types';

const HALF_YEAR_WEEKS = 26;

/** All of the history: a bar a month up to 3 years, a quarter up to 10. */
const MAX_MONTHS_BY_MONTH = 36;
const MAX_MONTHS_BY_QUARTER = 120;

/** The part of an earlier period that has to be on record to compare with it. */
const MIN_COVERAGE = 0.5;

/**
 * How many periods back the same one of a year earlier is. Weeks go back 52,
 * so that the days of the week stay in line.
 */
const PERIODS_IN_YEAR: Record<Exclude<PeriodKind, 'all'>, number> = {
  week: 52,
  month: 12,
  halfYear: 2,
  year: 1,
};

const GRAINS: Record<Exclude<PeriodKind, 'all'>, Grain> = {
  week: 'day',
  month: 'day',
  halfYear: 'week',
  year: 'month',
};

function getWindow(
  kind: Exclude<PeriodKind, 'all'>,
  offset: number,
  {today, weekStart}: PeriodOptions,
): DayWindow {
  switch (kind) {
    case 'month':
      return {
        start: startOfMonth(today, offset),
        end: startOfMonth(today, offset + 1) - 1,
      };
    case 'year':
      return {
        start: startOfYear(today, offset),
        end: startOfYear(today, offset + 1) - 1,
      };
    case 'week':
    case 'halfYear':
    default: {
      const weeks = kind === 'week' ? 1 : HALF_YEAR_WEEKS;
      const nextWeek = startOfWeek(today, weekStart) + DAYS_PER_WEEK;
      const end = nextWeek + offset * weeks * DAYS_PER_WEEK - 1;
      return {start: end - weeks * DAYS_PER_WEEK + 1, end};
    }
  }
}

function getWholeHistory({today, weekStart, firstDay}: PeriodOptions): Period {
  const history = {start: Math.min(firstDay ?? today, today), end: today};
  const months = countMonths(history);
  let grain: Grain = 'year';
  if (months <= MAX_MONTHS_BY_MONTH) {
    grain = 'month';
  } else if (months <= MAX_MONTHS_BY_QUARTER) {
    grain = 'quarter';
  }
  // Out to the ends of the first and the last bar, so that every bar is a
  // whole month, quarter or year.
  const window = {
    start: getGrainWindow(history.start, grain, weekStart).start,
    end: getGrainWindow(history.end, grain, weekStart).end,
  };
  return {
    kind: 'all',
    offset: 0,
    window,
    elapsed: {start: window.start, end: today},
    grain,
    firstDay: history.start,
    isCurrent: true,
    hasPrevious: false,
    hasNext: false,
  };
}

/**
 * @param offset 0 for the current period, -1 for the one before it and so on.
 *   `all` has only the one.
 */
function getPeriod(
  kind: PeriodKind,
  offset: number,
  options: PeriodOptions,
): Period {
  if (kind === 'all') {
    return getWholeHistory(options);
  }
  const {today, firstDay} = options;
  const window = getWindow(kind, offset, options);
  return {
    kind,
    offset,
    window,
    elapsed: {start: window.start, end: Math.min(window.end, today)},
    grain: GRAINS[kind],
    isCurrent: offset === 0,
    hasPrevious: firstDay !== undefined && firstDay < window.start,
    hasNext: offset < 0,
  };
}

/**
 * The earlier stretch to compare a period with, or `undefined` when the person
 * hadn't logged for at least half of it. A comparison for the current period
 * is cut to as many days as have passed of it, or to its own length when it is
 * the shorter one (all of February against 31 days of March).
 */
function getReference(
  period: Period,
  kind: ReferenceKind,
  options: PeriodOptions,
): Reference | undefined {
  const {firstDay} = options;
  if (period.kind === 'all' || firstDay === undefined) {
    return undefined;
  }
  const back = kind === 'previous' ? 1 : PERIODS_IN_YEAR[period.kind];
  const window = getWindow(period.kind, period.offset - back, options);
  const comparable = period.isCurrent
    ? {
        start: window.start,
        end: Math.min(window.end, window.start + countDays(period.elapsed) - 1),
      }
    : window;
  // Measured on the days compared and not on the whole earlier period: those
  // are the ones the figures stand on.
  const covered = countDays({
    start: Math.max(comparable.start, firstDay),
    end: comparable.end,
  });
  if (covered / countDays(comparable) < MIN_COVERAGE) {
    return undefined;
  }
  return {
    kind,
    window,
    comparable,
    coveredFrom: firstDay > comparable.start ? firstDay : undefined,
  };
}

/**
 * Every period of a kind with its totals, newest first, from the current one
 * back to the one that holds the first logged day.
 */
function listPeriods(
  ledger: Ledger,
  kind: PeriodKind,
  options: Omit<PeriodOptions, 'firstDay'>,
): PeriodTotals[] {
  const list: PeriodTotals[] = [];
  let hasMore = true;
  for (let offset = 0; hasMore; offset -= 1) {
    const period = getPeriod(kind, offset, {
      ...options,
      firstDay: ledger.firstDay,
    });
    const days = getDaysInWindow(ledger, period.window);
    list.push({
      period,
      units: days.reduce((sum, day) => sum + day.units, 0),
      drinkingDays: days.filter(day => !isAlcoholFree(day)).length,
    });
    hasMore = period.hasPrevious;
  }
  return list;
}

export {getPeriod, getReference, listPeriods};
