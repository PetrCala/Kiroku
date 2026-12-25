import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {DrinkingSession} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import {timestampToDateString} from './DataHandling';
import DateUtils from './DateUtils';
import {getSessionDay} from './DrinkingSessionUtils';
import {formatDay} from './ZonedTime';

/**
 * The day of a session in words: "Dec 11", with the year unless it's this one.
 * `today` is the reader's (`useToday`), the session's day its own.
 */
function formatSessionDay(
  session: Pick<DrinkingSession, 'start_time' | 'timezone'>,
  today: Timestamp,
  translate: LocaleContextProps['translate'],
  locale: Locale,
): string {
  const day = getSessionDay(session);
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
