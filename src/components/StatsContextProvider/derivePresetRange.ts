import {
  endOfDay,
  endOfMonth,
  endOfWeek,
  endOfYear,
  min,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subMilliseconds,
  subMonths,
  subWeeks,
  subYears,
} from 'date-fns';
import DateUtils from '@libs/DateUtils';
import type {RangePreset} from '@src/types/onyx/StatisticsFilters';

type DerivedRange = {
  start: Date;
  end: Date;
};

type DeriveParams = {
  preset: RangePreset;
  /** Today. The current period is the one it's in. */
  now: Date;
  /**
   * How far the current period reaches, when that's past today: the calendar's
   * last day (`getLastCalendarDay`). Defaults to `now`.
   */
  lastDay?: Date;
  /**
   * Period offset: `0` = current period, negative = N whole periods in the
   * past. Ignored for `All` and `Custom` (not pageable).
   */
  offset?: number;
  /** Required when `preset === 'Custom'`. */
  customStart?: Date;
  /** Required when `preset === 'Custom'`. */
  customEnd?: Date;
  /** Required when `preset === 'All'`. Falls back to `startOfDay(now)`. */
  earliestSessionAt?: Date;
};

/**
 * Pure mapping from a preset (+ "now" snapshot + period offset) to an
 * inclusive `[start, end]` window.
 *
 * At `offset === 0` the window is the period `now` is in, up to the end of
 * `lastDay` ("to date") and never past the period's own end: at 23:30 on 31
 * December a session can be in January already, and December stays the current
 * month.
 *
 * At `offset < 0` the window is the *full* prior period N steps back
 * (e.g. an entire previous month/week/year), contiguous with and not
 * overlapping the current window.
 *
 * `All` and `Custom` ignore `offset`. `Custom` returns the caller's stored
 * range verbatim; falls back to the current month when no range has been set.
 */
function derivePresetRange(params: DeriveParams): DerivedRange {
  const {
    preset,
    now,
    lastDay = now,
    offset = 0,
    customStart,
    customEnd,
    earliestSessionAt,
  } = params;
  const reach = endOfDay(lastDay);
  const weekStartsOn = DateUtils.getWeekStartsOn();
  const steps = -offset;

  switch (preset) {
    case 'W': {
      const base = subWeeks(now, steps);
      return {
        start: startOfWeek(base, {weekStartsOn}),
        end: min([endOfWeek(base, {weekStartsOn}), reach]),
      };
    }
    case 'M': {
      const base = subMonths(now, steps);
      return {start: startOfMonth(base), end: min([endOfMonth(base), reach])};
    }
    case '6M': {
      if (offset === 0) {
        return {start: startOfDay(subMonths(now, 6)), end: reach};
      }
      // Trailing 6-month window shifted back by 6·steps months, ending the
      // instant before the next (more recent) window begins.
      return {
        start: startOfDay(subMonths(now, 6 * (steps + 1))),
        end: subMilliseconds(startOfDay(subMonths(now, 6 * steps)), 1),
      };
    }
    case 'Y': {
      const base = subYears(now, steps);
      return {start: startOfYear(base), end: min([endOfYear(base), reach])};
    }
    case 'All':
      return {start: earliestSessionAt ?? startOfDay(now), end: reach};
    case 'Custom':
    default:
      return {
        start: customStart ?? startOfMonth(now),
        end: customEnd ?? min([endOfMonth(now), reach]),
      };
  }
}

export default derivePresetRange;
export type {DerivedRange, DeriveParams};
