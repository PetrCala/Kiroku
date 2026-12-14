import type {Day, Locale as DateFnsLocale} from 'date-fns';
import {formatInTimeZone} from 'date-fns-tz';
import DateUtils from '@libs/DateUtils';
import * as Localize from '@libs/Localize';
import BaseLocaleListener from '@libs/Localize/LocaleListener/BaseLocaleListener';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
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
 *   01:00 is "Friday night", the way people say it.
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
 */
function getDefaultSessionName(
  session: NameableSession,
  locale: Locale = BaseLocaleListener.getPreferredLocale(),
): string {
  const tz = session.timezone ?? CONST.DEFAULT_TIME_ZONE.selected;
  const dateFnsLocale = DateUtils.getDateFnsLocale(locale);
  // ISO day of week runs Monday 1 to Sunday 7; date-fns and the translations
  // index Sunday first.
  const calendarWeekdayIndex =
    Number(formatInTimeZone(session.start_time, tz, 'i')) % DAYS_IN_WEEK;

  if (!hasTimeOfDay(session)) {
    return capitalize(getWeekdayName(calendarWeekdayIndex, dateFnsLocale));
  }

  const hour = Number(formatInTimeZone(session.start_time, tz, 'H'));
  // The weekday is stepped back by index rather than by formatting an earlier
  // instant, which would name the wrong day around a daylight saving change.
  const weekdayIndex =
    hour < CONST.SESSION.PART_OF_DAY_START.MORNING
      ? (calendarWeekdayIndex + DAYS_IN_WEEK - 1) % DAYS_IN_WEEK
      : calendarWeekdayIndex;
  const partOfDay = Localize.translate(
    locale,
    `drinkingSession.partOfDay.${getPartOfDay(hour)}`,
  );
  return capitalize(
    Localize.translate(locale, 'drinkingSession.defaultName', {
      weekday: getWeekdayName(weekdayIndex, dateFnsLocale),
      weekdayIndex,
      partOfDay,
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
 */
function getSessionDisplayName(
  session: DrinkingSession | undefined,
  locale: Locale = BaseLocaleListener.getPreferredLocale(),
): string {
  const stored = session?.name?.trim();
  if (stored) {
    return stored;
  }
  if (!session) {
    return '';
  }
  return getDefaultSessionName(session, locale);
}

/** What typing over a session's name amounts to. */
type SessionRename =
  | {type: 'unchanged'}
  | {type: 'invalid'}
  | {type: 'rename'; name: string};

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
 */
function resolveSessionRename(
  session: DrinkingSession,
  text: string,
  locale: Locale = BaseLocaleListener.getPreferredLocale(),
): SessionRename {
  const name = text.trim();
  if (!name || name === getSessionDisplayName(session, locale)) {
    return {type: 'unchanged'};
  }
  if (!ValidationUtils.isValidSessionName(name)) {
    return {type: 'invalid'};
  }
  return {
    type: 'rename',
    name: name === getDefaultSessionName(session, locale) ? '' : name,
  };
}

export {
  getDefaultSessionName,
  getSessionDisplayName,
  getPartOfDay,
  hasTimeOfDay,
  resolveSessionRename,
};
export type {NameableSession, PartOfDay, SessionRename};
