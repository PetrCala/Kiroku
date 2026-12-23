import {differenceInCalendarDays, format} from 'date-fns';
import {toZonedTime} from 'date-fns-tz';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import DateUtils from '@libs/DateUtils';
import Str from '@libs/common/str';
import {getDeviceTimezone, sanitizeTimezone} from '@libs/TimezoneUtils';
import CONST from '@src/CONST';
import type Locale from '@src/types/onyx/Locale';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const HOURS_IN_DAY = 24;
const DAYS_IN_WEEK = 7;

/** `date-fns` patterns for the forms that carry a name or an order of parts. */
const FORMATS: Record<
  Locale,
  {weekday: string; date: string; dateWithYear: string}
> = {
  [CONST.LOCALES.EN]: {
    weekday: 'EEE',
    date: 'd MMM',
    dateWithYear: 'd MMM yyyy',
  },
  // The two-letter weekday is the usual Czech short one: "So", not "Sob".
  [CONST.LOCALES.CS_CZ]: {
    weekday: 'EEEEEE',
    date: 'd. M.',
    dateWithYear: 'd. M. yyyy',
  },
};

type ShortTimeContext = {
  now: Timestamp;

  /** The reader's own */
  timezone: SelectedTimezone | undefined;
  preferredLocale: Locale;
  translate: LocaleContextProps['translate'];
};

/**
 * How long ago a notification came, as short as a row's end allows
 * (docs/notifications.md, 6.3): "35 min", "3 h", "Yesterday", "Sat", "14 Dec",
 * and "14 Dec 2025" once the year is another one.
 *
 * Minutes and hours count what has passed, up to 23 hours, whatever midnight
 * says. From then on days are the reader's calendar days. A weekday stands for
 * the last six days only: the seventh has the same name as today.
 */
function formatShortTime(
  timestamp: Timestamp,
  {now, timezone, preferredLocale, translate}: ShortTimeContext,
): string {
  // The device's clock may be behind the server's. Nothing is from the future,
  // and what has just come reads as a minute.
  const elapsed = Math.max(now - timestamp, MINUTE);
  if (elapsed < HOUR) {
    return `${Math.floor(elapsed / MINUTE)} min`;
  }
  const zone = timezone ? sanitizeTimezone(timezone) : getDeviceTimezone();
  const then = toZonedTime(timestamp, zone);
  const today = toZonedTime(now, zone);
  const days = differenceInCalendarDays(today, then);
  const hours = Math.floor(elapsed / HOUR);
  // The second half is for the day of 25 hours, when clocks go back.
  if (hours < HOURS_IN_DAY || days === 0) {
    return `${hours} h`;
  }
  if (days === 1) {
    return translate('homeScreen.banners.lastSession.yesterday');
  }
  const formats = FORMATS[preferredLocale];
  const locale = DateUtils.getDateFnsLocale(preferredLocale);
  if (days < DAYS_IN_WEEK) {
    return Str.UCFirst(format(then, formats.weekday, {locale}));
  }
  return format(
    then,
    then.getFullYear() === today.getFullYear()
      ? formats.date
      : formats.dateWithYear,
    {locale},
  );
}

export default formatShortTime;
export type {ShortTimeContext};
