import {
  getPeriod,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from '@libs/Statistics/ledger';
import type {
  DayNumber,
  Period,
  PeriodKind,
  PeriodOptions,
} from '@libs/Statistics/ledger';
import {getMonthAndYear} from './dates';

const DAYS_PER_WEEK = 7;
const HALF_YEAR_DAYS = 26 * DAYS_PER_WEEK;

/** How many periods back from today's the one that holds `day` is, as 0 or less. */
function getOffsetOf(
  kind: PeriodKind,
  day: DayNumber,
  {today, weekStart}: Pick<PeriodOptions, 'today' | 'weekStart'>,
): number {
  let offset = 0;
  switch (kind) {
    case 'week':
      offset =
        (startOfWeek(day, weekStart) - startOfWeek(today, weekStart)) /
        DAYS_PER_WEEK;
      break;
    case 'month': {
      const from = getMonthAndYear(startOfMonth(today));
      const to = getMonthAndYear(startOfMonth(day));
      offset = (to.year - from.year) * 12 + to.month - from.month;
      break;
    }
    case 'halfYear': {
      const end = startOfWeek(today, weekStart) + DAYS_PER_WEEK - 1;
      offset = -Math.floor((end - day) / HALF_YEAR_DAYS);
      break;
    }
    case 'year':
      offset =
        getMonthAndYear(startOfYear(day)).year -
        getMonthAndYear(startOfYear(today)).year;
      break;
    case 'all':
    default:
      break;
  }
  return Math.min(0, offset);
}

/**
 * The period of a kind that holds `anchor`, or the current one without it. An
 * anchor and not an offset is what the screen remembers, so another kind opens
 * at the same place in time, and a new month doesn't move the one on screen.
 */
function getPeriodAt(
  kind: PeriodKind,
  anchor: DayNumber | undefined,
  options: PeriodOptions,
): Period {
  return getPeriod(
    kind,
    anchor === undefined ? 0 : getOffsetOf(kind, anchor, options),
    options,
  );
}

/** What to remember after going to a period: nothing for the current one. */
function getAnchorOf(period: Period): DayNumber | undefined {
  return period.isCurrent ? undefined : period.window.end;
}

export {getAnchorOf, getOffsetOf, getPeriodAt};
