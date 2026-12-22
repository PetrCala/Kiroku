import {
  addDays,
  eachDayOfInterval,
  eachMonthOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  formatDistanceToNow,
  isBefore,
  isSameDay,
  setDefaultOptions,
  startOfMonth,
  startOfWeek,
  subDays,
  subMinutes,
} from 'date-fns';
import {formatInTimeZone, toZonedTime, fromZonedTime} from 'date-fns-tz';
import {enUS} from 'date-fns/locale/en-US';
import {cs as CS_CZ} from 'date-fns/locale/cs';
import type {Locale as DateFnsLocale} from 'date-fns';
import throttle from 'lodash/throttle';
import Onyx from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import {timezoneBackwardMap} from '@src/TIMEZONES';
import type {SelectedTimezone, Timezone} from '@src/types/onyx/UserData';
import {getFirebaseAuth} from './Firebase/FirebaseApp';
import * as CurrentDate from './actions/CurrentDate';
import * as Localize from './Localize';
import Log from './Log';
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
  const tz = sanitizeTimezone(tzInput);
  // Get the date in the session's timezone
  const zonedDate = toZonedTime(date, tz);

  // Start of the month in the session's timezone
  const startOfMonthDate = startOfMonth(zonedDate);
  const startOfMonthUTC = fromZonedTime(startOfMonthDate, tz).getTime();

  // End of the month in the session's timezone
  let endOfMonthDate = endOfMonth(zonedDate);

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
 * Gets the user's stored time zone NVP and returns a localized
 * Date object for the given ISO-formatted datetime string
 */
function getLocalDateFromDatetime(
  locale: Locale,
  datetime?: string,
  selectedTimezone: SelectedTimezone = timezone.selected,
): Date {
  const currentSelectedTimezone = sanitizeTimezone(selectedTimezone);
  setLocale(locale);
  if (!datetime) {
    const res = toZonedTime(new Date(), currentSelectedTimezone);
    if (Number.isNaN(res.getTime())) {
      Log.warn(
        'DateUtils.getLocalDateFromDatetime: utcToZonedTime returned an invalid date. Returning current date.',
        {
          locale,
          datetime,
          currentSelectedTimezone,
        },
      );
      return new Date();
    }
    return res;
  }
  const parsedDatetime = new Date(`${datetime}Z`);
  return toZonedTime(parsedDatetime, currentSelectedTimezone);
}

/**
 * Checks if a given date is today in the specified time zone.
 *
 * @param date - The date to compare.
 * @param timeZone - The time zone to consider.
 * @returns True if the date is today; otherwise, false.
 */
function isToday(date: Date, timeZone: SelectedTimezone): boolean {
  const currentDate = new Date();
  const currentDateInTimeZone = toZonedTime(
    currentDate,
    sanitizeTimezone(timeZone),
  );
  return isSameDay(date, currentDateInTimeZone);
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

/**
 * Checks if a given date is tomorrow in the specified time zone.
 *
 * @param date - The date to compare.
 * @param timeZone - The time zone to consider.
 * @returns True if the date is tomorrow; otherwise, false.
 */
function isTomorrow(date: Date, timeZone: SelectedTimezone): boolean {
  const currentDate = new Date();
  const tomorrow = addDays(currentDate, 1); // Get the date for tomorrow in the current time zone
  const tomorrowInTimeZone = toZonedTime(tomorrow, sanitizeTimezone(timeZone));
  return isSameDay(date, tomorrowInTimeZone);
}

/**
 * Checks if a given date is yesterday in the specified time zone.
 *
 * @param date - The date to compare.
 * @param timeZone - The time zone to consider.
 * @returns True if the date is yesterday; otherwise, false.
 */
function isYesterday(date: Date, timeZone: SelectedTimezone): boolean {
  const currentDate = new Date();
  const yesterday = subDays(currentDate, 1); // Get the date for yesterday in the current time zone
  const yesterdayInTimeZone = toZonedTime(
    yesterday,
    sanitizeTimezone(timeZone),
  );
  return isSameDay(date, yesterdayInTimeZone);
}

/**
 * Formats an ISO-formatted datetime string to local date and time string
 *
 * e.g.
 *
 * Jan 20 at 5:30 PM          within the past year
 * Jan 20, 2019 at 5:30 PM    anything over 1 year ago
 */
function datetimeToCalendarTime(
  locale: Locale,
  datetime: string,
  includeTimeZone = false,
  currentSelectedTimezone: SelectedTimezone = timezone.selected,
  isLowercase = false,
): string {
  const date = getLocalDateFromDatetime(
    locale,
    datetime,
    currentSelectedTimezone,
  );
  const tz = includeTimeZone ? ' [UTC]Z' : '';
  let todayAt = Localize.translate(locale, 'common.todayAt');
  let tomorrowAt = Localize.translate(locale, 'common.tomorrowAt');
  let yesterdayAt = Localize.translate(locale, 'common.yesterdayAt');
  const at = Localize.translate(locale, 'common.conjunctionAt');
  const weekStartsOn = getWeekStartsOn();

  const startOfCurrentWeek = startOfWeek(new Date(), {weekStartsOn});
  const endOfCurrentWeek = endOfWeek(new Date(), {weekStartsOn});

  if (isLowercase) {
    todayAt = todayAt.toLowerCase();
    tomorrowAt = tomorrowAt.toLowerCase();
    yesterdayAt = yesterdayAt.toLowerCase();
  }

  if (isToday(date, currentSelectedTimezone)) {
    return `${todayAt} ${format(date, CONST.DATE.LOCAL_TIME_FORMAT)}${tz}`;
  }
  if (isTomorrow(date, currentSelectedTimezone)) {
    return `${tomorrowAt} ${format(date, CONST.DATE.LOCAL_TIME_FORMAT)}${tz}`;
  }
  if (isYesterday(date, currentSelectedTimezone)) {
    return `${yesterdayAt} ${format(date, CONST.DATE.LOCAL_TIME_FORMAT)}${tz}`;
  }
  if (date >= startOfCurrentWeek && date <= endOfCurrentWeek) {
    return `${format(date, CONST.DATE.MONTH_DAY_ABBR_FORMAT)} ${at} ${format(
      date,
      CONST.DATE.LOCAL_TIME_FORMAT,
    )}${tz}`;
  }
  return `${format(date, CONST.DATE.MONTH_DAY_YEAR_ABBR_FORMAT)} ${at} ${format(
    date,
    CONST.DATE.LOCAL_TIME_FORMAT,
  )}${tz}`;
}

/**
 * Converts an ISO-formatted datetime string into a localized string representation
 * that's relative to current moment in time.
 *
 * e.g.
 *
 * < 1 minute ago       within the past minute
 * 12 minutes ago       within the past hour
 * 1 hour ago           within the past day
 * 3 days ago           within the past month
 * Jan 20               within the past year
 * Jan 20, 2019         anything over 1 year
 */
function datetimeToRelative(locale: Locale, datetime: string): string {
  const date = getLocalDateFromDatetime(locale, datetime);
  return formatDistanceToNow(date, {addSuffix: true});
}

const THREE_HOURS = 1000 * 60 * 60 * 3;

/**
 * A throttled version of a function that updates the current date in Onyx store
 */
const updateCurrentDate = throttle(() => {
  const currentDate = format(new Date(), CONST.DATE.FNS_FORMAT_STRING);
  CurrentDate.setCurrentDate(currentDate);
}, THREE_HOURS);

/**
 * Initialises the event listeners that trigger the current date update
 */
function startCurrentDateUpdater() {
  const trackedEvents = ['mousemove', 'touchstart', 'keydown', 'scroll'];
  trackedEvents.forEach(eventName => {
    document.addEventListener(eventName, updateCurrentDate);
  });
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
  datetimeToCalendarTime,
  datetimeToRelative,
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
  setLocale,
  setTimezoneUpdated,
  startCurrentDateUpdater,
};

export default DateUtils;
