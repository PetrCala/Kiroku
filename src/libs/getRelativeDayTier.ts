import {
  differenceInCalendarDays,
  differenceInMonths,
  differenceInYears,
} from 'date-fns';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import {dateStringToDate} from './DataHandling';

type RelativeDayTier =
  | {unit: 'today' | 'yesterday'}
  | {unit: 'days' | 'months' | 'years'; count: number};

/**
 * Buckets how long ago `day` was, for day-granularity relative-time copy
 * ("Today" / "Yesterday" / "N days ago" / "N months ago" / "N years ago").
 *
 * Months and years switch over only once a FULL month/year has elapsed, never
 * on a mere calendar boundary crossing. A June 29 session viewed on July 2 is
 * "3 days ago", not "1 month ago"; a Dec 31 session viewed on Jan 1 is
 * "Yesterday", not "1 year ago". The days tier therefore runs up to ~30 before
 * "1 month ago" takes over, and months run up to 11 before "1 year ago".
 *
 * A day after `today` is "today": a session can already be on tomorrow's date
 * in its own timezone.
 */
function getRelativeDayTier(
  day: DateString,
  today: DateString,
): RelativeDayTier {
  const date = dateStringToDate(day);
  const todayDate = dateStringToDate(today);
  const years = differenceInYears(todayDate, date);
  if (years >= 1) {
    return {unit: 'years', count: years};
  }
  const months = differenceInMonths(todayDate, date);
  if (months >= 1) {
    return {unit: 'months', count: months};
  }
  const days = differenceInCalendarDays(todayDate, date);
  if (days >= 2) {
    return {unit: 'days', count: days};
  }
  return {unit: days === 1 ? 'yesterday' : 'today'};
}

export default getRelativeDayTier;
