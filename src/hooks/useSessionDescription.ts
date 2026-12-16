import {format, isSameYear} from 'date-fns';
import {toZonedTime} from 'date-fns-tz';
import DateUtils from '@libs/DateUtils';
import {calculateTotalUnits} from '@libs/DrinkingSessionUtils';
import {getSessionDisplayName} from '@libs/SessionName';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import useCurrentUserPreferences from './useCurrentUserPreferences';
import useLocalize from './useLocalize';

type SessionDescription = {
  /** The session's own name, or the one it goes by until it has one */
  name: string;

  /** "Dec 11", with the year unless it's this one */
  day: string;

  /** "6 units" */
  units: string;
};

/**
 * One of the user's own sessions in a few words: enough to tell it from the one
 * next to it before something is done to it.
 */
function useSessionDescription(session: DrinkingSession): SessionDescription {
  const {translate, preferredLocale} = useLocalize();
  const preferences = useCurrentUserPreferences();
  const unitCount = calculateTotalUnits(
    session,
    preferences?.drinks_to_units,
    true,
  );
  const start = toZonedTime(
    session.start_time,
    session.timezone ?? CONST.DEFAULT_TIME_ZONE.selected,
  );

  return {
    name: getSessionDisplayName(session),
    day: format(
      start,
      translate(
        isSameYear(start, new Date())
          ? 'sessionMenu.dayFormat'
          : 'sessionMenu.dayWithYearFormat',
      ),
      {locale: DateUtils.getDateFnsLocale(preferredLocale)},
    ),
    units: `${unitCount} ${translate('sessionNumbers.units', {unitCount})}`,
  };
}

export default useSessionDescription;
export type {SessionDescription};
