import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type Locale from '@src/types/onyx/Locale';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import {timestampToDateString} from './DataHandling';
import DateUtils from './DateUtils';
import {getSessionDay} from './DrinkingSessionUtils';
import {formatDay} from './ZonedTime';

/**
 * The day of a session in words: "Dec 11", with the year unless it's this one.
 *
 * @param dayStartHour The hour the day of the session's owner starts at.
 * @param today The reader's (`useToday`).
 */
function formatSessionDay(
  session: Parameters<typeof getSessionDay>[0],
  dayStartHour: DayStartHour,
  today: Timestamp,
  translate: LocaleContextProps['translate'],
  locale: Locale,
): string {
  const day = getSessionDay(session, dayStartHour);
  const isThisYear =
    day.slice(0, 4) === timestampToDateString(today).slice(0, 4);
  return formatDay(
    day,
    translate(
      isThisYear ? 'sessionMenu.dayFormat' : 'sessionMenu.dayWithYearFormat',
    ),
    DateUtils.getDateFnsLocale(locale),
  );
}

export default formatSessionDay;
