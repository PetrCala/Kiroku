import minBy from 'lodash/minBy';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import DateUtils from './DateUtils';
import {formatDay, getDay, getTimeOfDay, setTimeOfDay} from './ZonedTime';
import type {TimeOfDay} from './ZonedTime';

/**
 * Where a typed clock time lands. The user types an hour and a minute and never
 * a day, so the `place` functions pick the day, by what the time stands for.
 *
 * They go by the time as it was BEFORE the edit. The fields commit on every
 * keystroke, so on the way from 01 to 23 there's a 02, and the day picked for
 * that one mustn't decide the day of the next.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

type SessionTimes = Pick<DrinkingSession, 'start_time' | 'end_time' | 'type'>;

/**
 * Read a numeric time field, keeping it inside `[0, max]`.
 *
 * Anything unparseable reads as 0 rather than `NaN`, which would turn the whole
 * timestamp invalid. Separators a keyboard may insert are stripped, and only
 * the first two digits count, so a fast typist cannot produce "745" hours.
 */
function clampTimeField(text: string, max: number): number {
  const digits = text.replace(/\D/g, '').slice(0, 2);
  return Math.min(Number(digits), max);
}

/**
 * Every `time` on the day of `ts`, the day before and the day after. When `ts`
 * itself reads so, it comes first, seconds and all: a time typed back as it was
 * changes nothing.
 */
function getOccurrences(
  time: TimeOfDay,
  ts: number,
  timezone: string,
): number[] {
  // 24 hours from noon is always the next day. From 23:30 it isn't, when the
  // clocks change.
  const noon = setTimeOfDay(ts, timezone, 12, 0);
  const occurrences = [noon - DAY_MS, noon, noon + DAY_MS].map(day =>
    setTimeOfDay(day, timezone, time.hours, time.minutes),
  );
  const {hours, minutes} = getTimeOfDay(ts, timezone);
  return hours === time.hours && minutes === time.minutes
    ? [ts, ...occurrences]
    : occurrences;
}

/** The candidate closest to `ts`, the first one of a tie. */
function getClosest(candidates: number[], ts: number): number | undefined {
  return minBy(candidates, candidate => Math.abs(candidate - ts));
}

/**
 * A new start for `session`. One logged live really began at a time close to
 * its start, perhaps on the other side of midnight, and never in the future.
 * One entered afterwards keeps the day it was entered for.
 */
function placeStartTime(
  time: TimeOfDay,
  session: SessionTimes,
  timezone: string,
  now = Date.now(),
): number {
  const {start_time: start, type} = session;
  const occurrences = getOccurrences(time, start, timezone);
  const candidates =
    type === CONST.SESSION.TYPES.LIVE
      ? occurrences.filter(ts => ts <= Math.max(now, start))
      : occurrences.filter(
          ts => getDay(ts, timezone) === getDay(start, timezone),
        );
  return getClosest(candidates, start) ?? start;
}

/**
 * A new end for `session`, now that it starts at `start`: the next such time
 * after the start, so a night runs over midnight. Never by the old end, which is
 * hours off when somebody forgot to end the session. Not on a later day that's
 * still in the future, though. The end is then on the start's day and before it,
 * which is for the screen to refuse.
 */
function placeEndTime(
  time: TimeOfDay,
  start: number,
  session: SessionTimes,
  timezone: string,
  now = Date.now(),
): number {
  const {end_time: oldEnd = session.start_time} = session;
  const old = getTimeOfDay(oldEnd, timezone);
  if (
    oldEnd >= start &&
    old.hours === time.hours &&
    old.minutes === time.minutes
  ) {
    return oldEnd;
  }
  const next = Math.min(
    ...getOccurrences(time, start, timezone).filter(ts => ts >= start),
  );
  return next <= now || getDay(next, timezone) === getDay(start, timezone)
    ? next
    : setTimeOfDay(start, timezone, time.hours, time.minutes);
}

/**
 * A new time for a drink that was at `ts`: inside the session if it can be.
 *
 * If it can't, the drink of a session logged live goes close to where it was.
 * One entered afterwards may have been anywhere, since a drink is stamped with
 * the start until it's given a time, so it goes close to the session instead,
 * and not to a day before the session's own.
 */
function placeDrinkTime(
  time: TimeOfDay,
  ts: number,
  session: SessionTimes,
  timezone: string,
): number {
  const {start_time: start, end_time: end = start, type} = session;
  const occurrences = [ts, start, end].flatMap(around =>
    getOccurrences(time, around, timezone),
  );
  const inside = occurrences.filter(
    candidate => candidate >= start && candidate <= end,
  );
  if (inside.length > 0 || type === CONST.SESSION.TYPES.LIVE) {
    return getClosest(inside.length > 0 ? inside : occurrences, ts) ?? ts;
  }
  const startDay = getDay(start, timezone);
  return (
    minBy(
      occurrences.filter(candidate => getDay(candidate, timezone) >= startDay),
      candidate => Math.max(start - candidate, candidate - end),
    ) ?? ts
  );
}

/**
 * The label of a time, with its day when that isn't the one the reader takes it
 * for: "End · Sat, Dec 26".
 */
function getTimeLabel(
  label: string,
  ts: number,
  timezone: string,
  expectedDay: DateString,
  {
    translate,
    preferredLocale,
  }: Pick<LocaleContextProps, 'translate' | 'preferredLocale'>,
): string {
  const day = getDay(ts, timezone);
  if (day === expectedDay) {
    return label;
  }
  return `${label} · ${formatDay(
    day,
    translate('sessionTimesScreen.dayFormat'),
    DateUtils.getDateFnsLocale(preferredLocale),
  )}`;
}

export {
  clampTimeField,
  getTimeLabel,
  placeDrinkTime,
  placeEndTime,
  placeStartTime,
};
