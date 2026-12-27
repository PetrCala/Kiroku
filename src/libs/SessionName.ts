import type {Day, Locale as DateFnsLocale} from 'date-fns';
import DateUtils from '@libs/DateUtils';
import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import * as Localize from '@libs/Localize';
import BaseLocaleListener from '@libs/Localize/LocaleListener/BaseLocaleListener';
import {getDayOfSession} from '@libs/SessionDay';
import {resolveLocalParts} from '@libs/Statistics/localParts';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import * as ValidationUtils from './ValidationUtils';

type PartOfDay = 'morning' | 'lunchtime' | 'afternoon' | 'evening' | 'night';

/** The fields of a session its default name is made from. */
type NameableSession = Pick<
  DrinkingSession,
  'start_time' | 'end_time' | 'timezone' | 'ongoing' | 'type'
>;

const DAYS_IN_WEEK = 7;

/** The part of the day a local hour (0 to 23) falls into. */
function getPartOfDay(hour: number): PartOfDay {
  const start = CONST.SESSION.PART_OF_DAY_START;
  if (hour >= start.NIGHT || hour < start.MORNING) {
    return 'night';
  }
  if (hour < start.LUNCHTIME) {
    return 'morning';
  }
  if (hour < start.AFTERNOON) {
    return 'lunchtime';
  }
  if (hour < start.EVENING) {
    return 'afternoon';
  }
  return 'evening';
}

/**
 * The weekday (0 is Sunday) and the part of the day a session is named after.
 *
 * On midnight the hours up to the morning belong to the night before, though the
 * calendar has them on the date they're on. With another day start hour the name
 * goes by the session's day, as the calendar does: the hours before it are the
 * night, and the morning begins with it, however early.
 */
function getNameParts(
  session: NameableSession,
  dayStartHour: DayStartHour,
): {weekdayIndex: number; partOfDay: PartOfDay} | null {
  const timezone = getSessionTimezone(session);
  const start = resolveLocalParts(session.start_time, timezone);
  if (!start) {
    return null;
  }
  const {localHour: hour, calendarDow} = start;
  if (dayStartHour === CONST.DAY_BOUNDARY.MIDNIGHT) {
    // Stepped back by index rather than by reading an earlier instant, which
    // would name the wrong day around a daylight saving change.
    const isNightBefore = hour < CONST.SESSION.PART_OF_DAY_START.MORNING;
    return {
      weekdayIndex: isNightBefore
        ? (calendarDow + DAYS_IN_WEEK - 1) % DAYS_IN_WEEK
        : calendarDow,
      partOfDay: getPartOfDay(hour),
    };
  }
  const day = getDayOfSession(session, timezone, dayStartHour);
  const weekdayIndex = new Date(Date.parse(day)).getUTCDay();
  if (hour < dayStartHour) {
    return {weekdayIndex, partOfDay: 'night'};
  }
  return {
    weekdayIndex,
    partOfDay:
      hour < CONST.SESSION.PART_OF_DAY_START.LUNCHTIME
        ? 'morning'
        : getPartOfDay(hour),
  };
}

/**
 * Whether a session's start says what time of day it happened at.
 *
 * A live session starts when the user taps start, so its start is a real clock
 * reading. A session entered after the fact is given a day only: its start and
 * end are one stamp, set from the picked date, and the hour in it means
 * nothing (it is usually just after midnight). Such a session gains a time of
 * day only once the user gives it a start and an end that differ.
 *
 * A session that fits neither description counts as having no time of day. A
 * name without a part of the day is merely shorter; a part of the day read off
 * a meaningless hour would be wrong.
 */
function hasTimeOfDay(session: NameableSession): boolean {
  if (session.ongoing || session.type === CONST.SESSION.TYPES.LIVE) {
    return true;
  }
  return (
    session.end_time !== undefined && session.end_time > session.start_time
  );
}

/**
 * The name a session shows until the user gives it one (RFC §9), in the
 * session's timezone and the viewer's language.
 *
 * - A session with a time of day is named after its weekday and the part of
 *   the day it started in: "Friday evening", "Páteční večer". The hours after
 *   midnight belong to the night before, so a session started on Saturday at
 *   01:00 is "Friday night", the way people say it. How long the night lasts
 *   goes by the hour the owner's day starts at (docs/day-boundary.md, 6).
 * - A session with a day only (see `hasTimeOfDay`) is named after that day:
 *   "Friday", "Pátek". It keeps the calendar day the user picked for it,
 *   whatever hour its stamp happens to carry.
 *
 * Only the start counts. A live session is often left running until the next
 * day, so where it ends says little about when it happened.
 *
 * The name is never stored: it is worked out wherever a session without a name
 * is shown, so it follows the viewer's language and any later change to this
 * rule. The first letter is capitalized so it reads as a title in every
 * language.
 *
 * @param dayStartHour The hour the day of the session's owner starts at. Midnight
 * where it isn't known.
 */
function getDefaultSessionName(
  session: NameableSession,
  dayStartHour: DayStartHour,
  locale: Locale = BaseLocaleListener.getPreferredLocale(),
): string {
  const dateFnsLocale = DateUtils.getDateFnsLocale(locale);

  if (!hasTimeOfDay(session)) {
    // Only a session that wasn't logged live comes here, so the hour its owner's
    // day starts at doesn't move it.
    const calendarDay = resolveLocalParts(
      session.start_time,
      getSessionTimezone(session),
    );
    return calendarDay
      ? capitalize(getWeekdayName(calendarDay.calendarDow, dateFnsLocale))
      : '';
  }

  const parts = getNameParts(session, dayStartHour);
  // Half a session, with no start yet, has nothing to be named after.
  if (!parts) {
    return '';
  }
  const {weekdayIndex, partOfDay} = parts;
  return capitalize(
    Localize.translate(locale, 'drinkingSession.defaultName', {
      weekday: getWeekdayName(weekdayIndex, dateFnsLocale),
      weekdayIndex,
      partOfDay: Localize.translate(
        locale,
        `drinkingSession.partOfDay.${partOfDay}`,
      ),
    }),
  );
}

/** The full name of a weekday (0 is Sunday) in a date-fns locale. */
function getWeekdayName(
  weekdayIndex: number,
  dateFnsLocale: DateFnsLocale,
): string {
  return dateFnsLocale.localize.day(weekdayIndex as Day, {width: 'wide'});
}

function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * The name to show for a session: the one the user gave it, or the generated
 * default (`getDefaultSessionName`) when they gave none or blanked it out. A
 * session therefore reads as named everywhere it is listed, whether it was
 * started on the phone, on the watch, or converted by the backfill (RFC §15).
 *
 * @param dayStartHour As in `getDefaultSessionName`.
 */
function getSessionDisplayName(
  session: DrinkingSession | undefined,
  dayStartHour: DayStartHour,
  locale: Locale = BaseLocaleListener.getPreferredLocale(),
): string {
  const stored = session?.name?.trim();
  if (stored) {
    return stored;
  }
  if (!session) {
    return '';
  }
  return getDefaultSessionName(session, dayStartHour, locale);
}

/** What typing over a session's name amounts to. */
type SessionRename =
  {type: 'unchanged'} | {type: 'invalid'} | {type: 'rename'; name: string};

/**
 * Work out what to do with the text a user left in a session's name field
 * when the name is edited where it is shown, with no form around it.
 *
 * - Nothing typed, or the name as it already reads, changes nothing. An empty
 *   field is a way out of the edit, not a request for a blank name.
 * - A name that fails the session-name rules is refused.
 * - The generated default typed back over a name clears the stored one, so
 *   the session goes back to a name that is worked out when shown. Storing
 *   that text would freeze it in one language.
 *
 * @param dayStartHour As in `getDefaultSessionName`.
 */
function resolveSessionRename(
  session: DrinkingSession,
  text: string,
  dayStartHour: DayStartHour,
  locale: Locale = BaseLocaleListener.getPreferredLocale(),
): SessionRename {
  const name = text.trim();
  if (!name || name === getSessionDisplayName(session, dayStartHour, locale)) {
    return {type: 'unchanged'};
  }
  if (!ValidationUtils.isValidSessionName(name)) {
    return {type: 'invalid'};
  }
  return {
    type: 'rename',
    name:
      name === getDefaultSessionName(session, dayStartHour, locale) ? '' : name,
  };
}

export {getDefaultSessionName, getSessionDisplayName, resolveSessionRename};
export type {NameableSession};
