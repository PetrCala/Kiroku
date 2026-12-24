import {
  eachDayOfInterval,
  eachMonthOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isBefore,
  setDefaultOptions,
  startOfMonth,
  startOfWeek,
  subMinutes,
} from 'date-fns';
import {formatInTimeZone, toZonedTime, fromZonedTime} from 'date-fns-tz';
import {enUS} from 'date-fns/locale/en-US';
import {cs as CS_CZ} from 'date-fns/locale/cs';
import type {Locale as DateFnsLocale} from 'date-fns';
import Onyx from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import {timezoneBackwardMap} from '@src/TIMEZONES';
import type {SelectedTimezone, Timezone} from '@src/types/onyx/UserData';
import {getFirebaseAuth} from './Firebase/FirebaseApp';
import {
  getDeviceTimezone as resolveDeviceTimezone,
  sanitizeTimezone,
} from './TimezoneUtils';

type Locale = ValueOf<typeof CONST.LOCALES>;
type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

let timezone: Required<Timezone> = CONST.DEFAULT_TIME_ZONE;
Onyx.connect({
  key: ONYXKEYS.USER_DATA_LIST,
  callback: value => {
    // Safe to call getFirebaseAuth() here - Onyx callbacks run after app initialization
    const auth = getFirebaseAuth();
    if (!auth?.currentUser) {
      return;
    }
    const currentUserID = auth?.currentUser?.uid;
    const userDataTimezone = value?.[currentUserID]?.timezone;
    timezone = {
      // Validate on read, not only on resolve: a zone persisted by an older
      // build or synced from another device can be a name this engine refuses
      // as a `timeZone` option, and every formatter below would throw on it.
      selected: sanitizeTimezone(
        userDataTimezone?.selected ?? CONST.DEFAULT_TIME_ZONE.selected,
      ),
      automatic:
        userDataTimezone?.automatic ?? CONST.DEFAULT_TIME_ZONE.automatic,
    };
  },
});

let networkTimeSkew = 0;
Onyx.connect({
  key: ONYXKEYS.NETWORK,
  callback: value => (networkTimeSkew = value?.timeSkew ?? 0),
});

/**
 * Get the day of the week that the week starts on
 */
function getWeekStartsOn(): WeekDay {
  return CONST.WEEK_STARTS_ON;
}

/**
 * Get the day of the week that the week ends on
 */
function getWeekEndsOn(): WeekDay {
  const weekStartsOn = getWeekStartsOn();

  return weekStartsOn === 0 ? 6 : ((weekStartsOn - 1) as WeekDay);
}

/**
 * Gets the locale string and setting default locale for date-fns
 */
function setLocale(localeString: Locale) {
  switch (localeString) {
    case CONST.LOCALES.EN:
      setDefaultOptions({locale: enUS});
      break;
    case CONST.LOCALES.CS_CZ:
      setDefaultOptions({locale: CS_CZ});
      break;
    default:
      break;
  }
}

/**
 * Resolve an app locale to its `date-fns` locale object. Pass the result as the
 * `{locale}` option to `format()` so the output is localized deterministically,
 * without depending on the global `setDefaultOptions` default.
 */
function getDateFnsLocale(localeString: Locale): DateFnsLocale {
  return localeString === CONST.LOCALES.CS_CZ ? CS_CZ : enUS;
}

function getDayStartAndEndUTC(date: Date, tzInput: SelectedTimezone) {
  const tz = sanitizeTimezone(tzInput);
  const dateString = format(date, 'yyyy-MM-dd');
  const startOfDayUTC = fromZonedTime(`${dateString} 00:00:00`, tz).getTime();
  const endOfDayUTC = fromZonedTime(`${dateString} 23:59:59.999`, tz).getTime();
  return {startOfDayUTC, endOfDayUTC};
}

function getMonthStartAndEndUTC(
  date: Date,
  tzInput: string,
  untilToday: boolean,
) {
  // `date` names the month on this device's calendar, like the day above. Don't
  // move it to the session's timezone: midnight on the 1st can be the month before.
  const tz = sanitizeTimezone(tzInput);

  // Start of the month in the session's timezone
  const startOfMonthDate = startOfMonth(date);
  const startOfMonthUTC = fromZonedTime(startOfMonthDate, tz).getTime();

  // End of the month in the session's timezone
  let endOfMonthDate = endOfMonth(date);

  if (untilToday) {
    const todayInTz = toZonedTime(new Date(), tz);
    const todayEndInTz = endOfDay(todayInTz);

    // If today is before the end of the month, use today as the end date
    if (todayEndInTz.getTime() < endOfMonthDate.getTime()) {
      endOfMonthDate = todayEndInTz;
    }
  }

  const endOfMonthUTC = fromZonedTime(endOfMonthDate, tz).getTime();

  return {startOfMonthUTC, endOfMonthUTC};
}

/**
 * Returns a localized time string based on the provided date, format string, and selected timezone.
 *
 * @param date - The date to be formatted. Can be a Date object, a string, or a timestamp.
 * @param - The format string to use for formatting the time. Defaults to a predefined short time format.
 * @returns The formatted time string localized to the selected timezone.
 */
function getLocalizedTime(
  date: Date | string | number | undefined | null,
  selectedTimezone: SelectedTimezone = timezone.selected,
  formatString: string = CONST.DATE.SHORT_TIME_FORMAT,
): string {
  if (!date) {
    return 'unknown';
  }
  return formatInTimeZone(
    date,
    sanitizeTimezone(selectedTimezone),
    formatString,
  );
}

function getLocalizedDay(
  date: Date | string | number | undefined | null,
  selectedTimezone: SelectedTimezone = timezone.selected,
  formatString: string = CONST.DATE.SHORT_DATE_FORMAT,
): string {
  if (!date) {
    return 'unknown';
  }
  const day = toZonedTime(date, sanitizeTimezone(selectedTimezone));
  return format(day, formatString);
}

function getCurrentTimezone(): Required<Timezone> {
  const currentTimezone = resolveDeviceTimezone();
  if (timezone.automatic && timezone.selected !== currentTimezone) {
    return {...timezone, selected: currentTimezone};
  }
  return timezone;
}

/**
 * @returns [January, Fabruary, March, April, May, June, July, August, ...]
 */
function getMonthNames(preferredLocale: Locale): string[] {
  if (preferredLocale) {
    setLocale(preferredLocale);
  }
  const fullYear = new Date().getFullYear();
  const monthsArray = eachMonthOfInterval({
    start: new Date(fullYear, 0, 1), // January 1st of the current year
    end: new Date(fullYear, 11, 31), // December 31st of the current year
  });

  // eslint-disable-next-line rulesdir/prefer-underscore-method
  return monthsArray.map(monthDate =>
    format(monthDate, CONST.DATE.MONTH_FORMAT),
  );
}

/**
 * @returns Localized standalone abbreviated month names, e.g. [Jan, Feb, ...]
 */
function getMonthShortNames(preferredLocale: Locale): string[] {
  if (preferredLocale) {
    setLocale(preferredLocale);
  }
  const fullYear = new Date().getFullYear();
  const monthsArray = eachMonthOfInterval({
    start: new Date(fullYear, 0, 1),
    end: new Date(fullYear, 11, 31),
  });

  // eslint-disable-next-line rulesdir/prefer-underscore-method
  return monthsArray.map(monthDate =>
    format(monthDate, CONST.DATE.SHORT_MONTH_FORMAT),
  );
}

/**
 * Localized abbreviated weekday names in absolute (Sunday-first) order, e.g.
 * [Sun, Mon, Tue, ...]. Callers rotate to their own week start. Used as the
 * single source of truth for every calendar's weekday header.
 */
function getDayShortNames(preferredLocale: Locale): string[] {
  if (preferredLocale) {
    setLocale(preferredLocale);
  }
  const startOfCurrentWeek = startOfWeek(new Date(), {weekStartsOn: 0});
  const endOfCurrentWeek = endOfWeek(new Date(), {weekStartsOn: 0});
  const daysOfWeek = eachDayOfInterval({
    start: startOfCurrentWeek,
    end: endOfCurrentWeek,
  });

  // eslint-disable-next-line rulesdir/prefer-underscore-method
  return daysOfWeek.map(date => format(date, 'eee'));
}

// Used to throttle automatic timezone updates (e.g. on app foreground).
const TIMEZONE_UPDATE_THROTTLE_MINUTES = 5;
// Seed in the past so the first update after launch/login is allowed through.
let lastUpdatedTimezoneTime = subMinutes(
  new Date(),
  TIMEZONE_UPDATE_THROTTLE_MINUTES + 1,
);

function canUpdateTimezone(): boolean {
  const currentTime = new Date();
  const throttleCutoff = subMinutes(
    currentTime,
    TIMEZONE_UPDATE_THROTTLE_MINUTES,
  );
  // Compare the last updated time with the throttle window.
  return isBefore(lastUpdatedTimezoneTime, throttleCutoff);
}

function setTimezoneUpdated() {
  lastUpdatedTimezoneTime = new Date();
}

/**
 * Get the UNIX timestamp in microseconds, with millisecond precision.
 */
function getMicroseconds(): number {
  return Date.now() * CONST.MICROSECONDS_PER_MS;
}

/**
 * The current time on the server's clock (epoch ms): this device's clock
 * corrected by the offset measured from kiroku-api's bootstrap responses (see
 * `HttpUtils`). Use it for timestamps the server orders by, so a phone whose
 * clock is minutes off doesn't scramble a shared timeline (Sessions v2 RFC
 * §5.5). Before the first measurement it is the device clock.
 */
function getServerTime(): number {
  return Date.now() + networkTimeSkew;
}

/**
 *
 * @param timezone
 * function format unsupported timezone to supported timezone
 * @returns Timezone
 */
function formatToSupportedTimezone(timezoneInput: Timezone): Timezone {
  if (!timezoneInput?.selected) {
    return timezoneInput;
  }
  return {
    selected:
      timezoneBackwardMap[timezoneInput.selected] ?? timezoneInput.selected,
    automatic: timezoneInput.automatic,
  };
}

const DateUtils = {
  canUpdateTimezone,
  formatToSupportedTimezone,
  getCurrentTimezone,
  getServerTime,
  getDateFnsLocale,
  getDayShortNames,
  getDayStartAndEndUTC,
  getMonthStartAndEndUTC,
  getLocalizedTime,
  getLocalizedDay,
  getMicroseconds,
  getMonthNames,
  getMonthShortNames,
  getWeekEndsOn,
  getWeekStartsOn,
  setTimezoneUpdated,
};

export default DateUtils;
