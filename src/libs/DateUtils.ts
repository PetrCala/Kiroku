import {
  eachDayOfInterval,
  eachMonthOfInterval,
  endOfWeek,
  format,
  setDefaultOptions,
  startOfWeek,
} from 'date-fns';
import {enUS} from 'date-fns/locale/en-US';
import {cs as CS_CZ} from 'date-fns/locale/cs';
import type {Locale as DateFnsLocale} from 'date-fns';
import Onyx from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserDataList} from '@src/types/onyx';
import type {DateString, Timestamp} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone, Timezone} from '@src/types/onyx/UserData';
import {getOwnDayStartHour} from './DayBoundary';
import {getFirebaseAuth} from './Firebase/FirebaseApp';
import {getCanonicalTimezone, getDeviceTimezone} from './TimezoneUtils';
import {formatDay, formatTime, getDay} from './ZonedTime';

type Locale = ValueOf<typeof CONST.LOCALES>;
type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

let userDataList: OnyxEntry<UserDataList>;
Onyx.connect({
  key: ONYXKEYS.USER_DATA_LIST,
  callback: value => (userDataList = value),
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

/**
 * The signed-in user's timezone setting. Who that is gets decided on each call,
 * because stored user data can arrive before the sign-in is restored.
 */
function getTimezoneSetting(): Timezone | undefined {
  const userID = getFirebaseAuth()?.currentUser?.uid;
  return userID ? userDataList?.[userID]?.timezone : undefined;
}

/** The timezone of the signed-in user's account, or the device's without one. */
function getAccountTimezone(): SelectedTimezone {
  const selected = getTimezoneSetting()?.selected;
  return selected ? getCanonicalTimezone(selected) : getDeviceTimezone();
}

/**
 * Today where the device is, for a user whose day starts at the hour they chose
 * (`docs/day-boundary.md`). In a component use `useToday`, which moves on by
 * itself. `new Date()` can be on another day (`docs/timezones.md`, section 6).
 */
function getToday(): DateString {
  return getDay(Date.now(), getDeviceTimezone(), getOwnDayStartHour());
}

/**
 * The timezone a new session starts in: the account's. While that's automatic
 * it's the device's, which the account may not have caught up with yet.
 */
function getCurrentTimezone(): SelectedTimezone {
  return getTimezoneSetting()?.automatic
    ? getDeviceTimezone()
    : getAccountTimezone();
}

/** The clock time at `ts`, `HH:mm`, in the account's timezone unless given one. */
function getLocalizedTime(
  ts: Timestamp | undefined | null,
  timezone: SelectedTimezone = getAccountTimezone(),
): string {
  return ts ? formatTime(ts, timezone) : 'unknown';
}

/** The day at `ts` in words, in the account's timezone unless given one. */
function getLocalizedDay(
  ts: Timestamp | undefined | null,
  timezone: SelectedTimezone = getAccountTimezone(),
  pattern: string = CONST.DATE.SHORT_DATE_FORMAT,
): string {
  return ts ? formatDay(getDay(ts, timezone), pattern) : 'unknown';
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

const DateUtils = {
  getAccountTimezone,
  getCurrentTimezone,
  getServerTime,
  getDateFnsLocale,
  getDayShortNames,
  getLocalizedTime,
  getLocalizedDay,
  getMicroseconds,
  getMonthNames,
  getToday,
  getMonthShortNames,
  getWeekEndsOn,
  getWeekStartsOn,
};

export default DateUtils;
