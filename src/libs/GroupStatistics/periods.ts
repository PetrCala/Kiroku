import {getPeriod, getReference} from '@libs/Statistics/ledger';
import type {
  DayNumber,
  Period,
  PeriodOptions,
  Reference,
  ReferenceKind,
} from '@libs/Statistics/ledger';
import type {GroupStatistics} from '@src/types/onyx';
import {getCompleteFrom} from './people';
import type {ComparedPerson, StatisticsRange} from './types';

/**
 * How long before a period somebody has to have had a drink to count as logging
 * (docs/group-statistics.md, 5). The period before it when that's longer.
 */
const QUIET_DAYS = 31;

/** Stands in for a first day nobody knows yet: earlier than any period. */
const UNKNOWN_FIRST_DAY = -Infinity;

/**
 * What `getPeriod` and `getReference` need to know about a group. `today` is the
 * last day that's over, the answer's `until`, because nothing after it counts.
 *
 * The first day is that of whoever began first. While it isn't known for
 * somebody, there's always an earlier period, and the read that goes with it
 * will tell. Not for the kind `all`, which needs a real one.
 *
 * @param people - `undefined` as long as there's no answer
 */
function getPeriodOptions({
  today,
  weekStart,
  people,
}: Pick<PeriodOptions, 'today' | 'weekStart'> & {
  people: readonly ComparedPerson[] | undefined;
}): PeriodOptions {
  if (!people) {
    return {today, weekStart, firstDay: UNKNOWN_FIRST_DAY};
  }
  const firstDays = people
    .filter(({level}) => level !== 'month')
    .map(({firstDay}) => firstDay ?? UNKNOWN_FIRST_DAY);
  return {
    today,
    weekStart,
    firstDay: firstDays.length > 0 ? Math.min(...firstDays) : undefined,
  };
}

/**
 * The period as one that's over, once its last day is. Here the last day that
 * counts is always over itself: on the 1st, the newest month is the whole one
 * that has just ended. `getPeriod` takes it for a running one, whose comparison
 * would leave out the 31st of the month before.
 */
function finishPeriod(period: Period): Period {
  return period.isCurrent && period.elapsed.end === period.window.end
    ? {...period, isCurrent: false}
    : period;
}

/** What a period is compared with. `undefined` if nobody was there for half of it. */
function getGroupReference(
  period: Period,
  kind: ReferenceKind,
  options: PeriodOptions,
): Reference | undefined {
  return getReference(finishPeriod(period), kind, options);
}

/** The first day that can keep a period from having "Nothing logged". */
function getQuietStart(period: Period, options: PeriodOptions): DayNumber {
  const before = getPeriod(period.kind, period.offset - 1, options);
  return Math.min(before.window.start, period.window.start - QUIET_DAYS);
}

/**
 * The first day a period needs: its own, that of the one it's compared with, or
 * the one from which on "Nothing logged" looks, whichever is the earliest.
 *
 * @param comparison - `undefined` when it isn't compared with anything
 */
function getNeededFrom(
  period: Period,
  comparison: ReferenceKind | undefined,
  options: PeriodOptions,
): DayNumber {
  const reference =
    comparison &&
    getReference(period, comparison, {
      ...options,
      firstDay: UNKNOWN_FIRST_DAY,
    });
  return Math.min(
    getQuietStart(period, options),
    reference?.window.start ?? Infinity,
  );
}

/**
 * Which days a period needs, and from which day on to ask: from the start of the
 * period two before it (docs/group-statistics.md, 7.4), and from what the one
 * before it needs if that's earlier, so that a step back never has to wait.
 */
function getStatisticsRange(
  period: Period,
  comparison: ReferenceKind,
  options: PeriodOptions,
): StatisticsRange {
  const {kind, offset} = period;
  const needed = getNeededFrom(period, comparison, options);
  return {
    needed,
    wanted: Math.min(
      needed,
      getPeriod(kind, offset - 2, options).window.start,
      getNeededFrom(getPeriod(kind, offset - 1, options), comparison, options),
    ),
  };
}

/** Whether an answer has everything there is from `day` on. */
function reachesBackTo(
  statistics: GroupStatistics | null | undefined,
  day: DayNumber,
): boolean {
  return (
    !!statistics &&
    Object.values(statistics.people ?? {}).every(
      person => getCompleteFrom(person, statistics.since) <= day,
    )
  );
}

export {
  finishPeriod,
  getGroupReference,
  getNeededFrom,
  getPeriodOptions,
  getQuietStart,
  getStatisticsRange,
  reachesBackTo,
  UNKNOWN_FIRST_DAY,
};
