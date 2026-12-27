import {endOfMonth} from 'date-fns';
import {formatDate, sessionsToDayMarking} from '@libs/DataHandling';
import {resolvePalette} from '@libs/SessionColorPalettes';
import {getDayOfSession} from '@libs/SessionDay';
import type {DrinkingSessionList, Preferences} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import type DrinkingSessionKeyValue from '@src/types/utils/databaseUtils';
import type {SessionsCalendarMarking} from './DayComponent/types';
import buildMonthSections from './buildMonthSections';
import type {MonthWeek} from './buildMonthSections';

/** 'YYYY-MM' bucket key for a (year, 0-based month) pair. */
function toMonthKey(year: number, month: number): string {
  return `${year}-${month + 1 < 10 ? '0' : ''}${month + 1}`;
}

/** Per-day cell payload for one calendar day of a derived month. */
type DayCellData = {
  /** Marking to paint the day tile with (green "sober" marking for in-range
   *  days without sessions, session-colored otherwise). */
  marking: SessionsCalendarMarking;
  /** Total units that day. Present only for days that have sessions —
   *  mirrors the legacy `unitsMap` sparseness. */
  units?: number;
};

/**
 * Everything the calendar needs to render one month, derived once and cached.
 * Object identity is stable across loaded-window widens (see the cache below),
 * which is what lets the week-list's row memoization hold while older months
 * stream in.
 */
type CalendarMonthData = {
  /** 'YYYY-MM'. */
  monthKey: string;
  /** Calendar year. */
  year: number;
  /** Calendar month (0-11). */
  month: number;
  /** Whole-month grid rows (the last month ends on the calendar's last day). */
  weeks: MonthWeek[];
  /** Cell payload for every in-range day of the month. */
  dayData: ReadonlyMap<DateString, DayCellData>;
  /** The month's sessions keyed by day — feeds the day-overview list merge. */
  entriesByDay: ReadonlyMap<DateString, DrinkingSessionKeyValue[]>;
  /** Sum of all session units in the month (the label row's total). */
  totalUnits: number;
};

type MonthEntriesByDay = ReadonlyMap<DateString, DrinkingSessionKeyValue[]>;

/**
 * Group a session list by the month of the day each session belongs to
 * (`getDayOfSession`), 'YYYY-MM' → day → entries. So a session near the end of a
 * month is derived with the month it renders in.
 *
 * @param defaultTimezone For sessions without one: the account's.
 * @param dayStartHour The hour the day of the sessions' owner starts at.
 */
function groupSessionsByMonth(
  sessions: DrinkingSessionList,
  defaultTimezone: string,
  dayStartHour: DayStartHour,
): Map<string, Map<DateString, DrinkingSessionKeyValue[]>> {
  const byMonth = new Map<string, Map<DateString, DrinkingSessionKeyValue[]>>();
  Object.entries(sessions).forEach(([sessionId, session]) => {
    // This runs over years of sessions each time the list changes, several times
    // at launch. `ZonedTime` asks `Intl` once per timezone and month, not once
    // per session.
    const dayKey = getDayOfSession(
      session,
      session.timezone ?? defaultTimezone,
      dayStartHour,
    );
    // Without a start it has none.
    if (!dayKey) {
      return;
    }
    const monthKey = dayKey.slice(0, 7);
    let dayMap = byMonth.get(monthKey);
    if (!dayMap) {
      dayMap = new Map();
      byMonth.set(monthKey, dayMap);
    }
    const existing = dayMap.get(dayKey);
    if (existing) {
      existing.push({sessionId, session});
    } else {
      dayMap.set(dayKey, [{sessionId, session}]);
    }
  });
  return byMonth;
}

type DeriveCalendarMonthArgs = {
  /** Calendar year. */
  year: number;
  /** Calendar month (0-11). */
  month: number;
  /** The month's sessions grouped by zoned day key (from
   *  `groupSessionsByMonth`), or undefined for a session-less month. */
  monthEntriesByDay: MonthEntriesByDay | undefined;
  /** Preferences with the resolved palette already substituted in (the hook's
   *  `effectivePreferences`). */
  effectivePreferences: Preferences;
  /** Last day to include: the calendar's last day in the month it's in, null
   *  (= whole month) in the ones before. */
  endClamp: Date | null;
};

/**
 * Derive one month's render payload: grid rows plus per-day markings, units,
 * session entries, and the month total. Pure — call `getDerivedCalendarMonth`
 * for the cached variant used on the render path.
 */
function deriveCalendarMonth({
  year,
  month,
  monthEntriesByDay,
  effectivePreferences,
  endClamp,
}: DeriveCalendarMonthArgs): CalendarMonthData {
  const monthStart = new Date(year, month, 1);
  const sections = buildMonthSections({
    start: monthStart,
    end: endClamp ?? endOfMonth(monthStart),
  });
  const weeks = sections.length > 0 ? sections[0].weeks : [];

  const paletteGreen = resolvePalette(
    effectivePreferences.session_color_palette,
  ).green;

  const dayData = new Map<DateString, DayCellData>();
  // Only in-range days enter `entriesByDay`: a session on a day after the last
  // one must not surface a day the grid doesn't render.
  const entriesByDay = new Map<DateString, DrinkingSessionKeyValue[]>();
  let totalUnits = 0;

  weeks.forEach(week => {
    week.days.forEach(dayKey => {
      if (!dayKey) {
        return;
      }
      const entries = monthEntriesByDay?.get(dayKey);
      const marking = entries
        ? sessionsToDayMarking(
            entries.map(entry => entry.session),
            effectivePreferences,
          )
        : null;
      if (!marking) {
        dayData.set(dayKey, {
          marking: {color: paletteGreen, isAlcoholFree: true},
        });
        return;
      }
      dayData.set(dayKey, {marking: marking.marking, units: marking.units});
      entriesByDay.set(dayKey, entries ?? []);
      totalUnits += marking.units;
    });
  });

  return {
    monthKey: toMonthKey(year, month),
    year,
    month,
    weeks,
    dayData,
    entriesByDay,
    totalUnits,
  };
}

type CachedMonth = {
  /** The month's session group at derive time — reference-compared to detect
   *  session changes (the grouping pass rebuilds all group maps whenever the
   *  source session list changes identity). */
  group: MonthEntriesByDay | undefined;
  value: CalendarMonthData;
};

// Month-derivation cache. Keyed first on the `effectivePreferences` identity
// (each mounted calendar builds its own object, so palettes/thresholds — and
// users — can never cross-contaminate; old branches are GC'd with their
// preferences object), then on `monthKey|endClampKey`. A loaded-window widen
// changes neither key nor group references, so previously derived months are
// returned by identity — the property the week-list's row memoization relies
// on. Plain module-level memoization keeps the render path free of ref access,
// which React Compiler would otherwise reject.
const monthCache = new WeakMap<Preferences, Map<string, CachedMonth>>();

/** Cached `deriveCalendarMonth`. See the cache notes above. */
function getDerivedCalendarMonth(
  args: DeriveCalendarMonthArgs,
): CalendarMonthData {
  let byMonth = monthCache.get(args.effectivePreferences);
  if (!byMonth) {
    byMonth = new Map();
    monthCache.set(args.effectivePreferences, byMonth);
  }
  // Past months derive the same payload regardless of when they're derived;
  // the last month is clamped at the calendar's last day, so its entry is keyed
  // by that day and naturally misses (recomputes) after a date rollover.
  const endClampKey = args.endClamp ? formatDate(args.endClamp) : '';
  const cacheKey = `${toMonthKey(args.year, args.month)}|${endClampKey}`;
  const cached = byMonth.get(cacheKey);
  if (cached && cached.group === args.monthEntriesByDay) {
    return cached.value;
  }
  const value = deriveCalendarMonth(args);
  byMonth.set(cacheKey, {group: args.monthEntriesByDay, value});
  return value;
}

export {
  deriveCalendarMonth,
  getDerivedCalendarMonth,
  groupSessionsByMonth,
  toMonthKey,
};
export type {CalendarMonthData, DayCellData, DeriveCalendarMonthArgs};
