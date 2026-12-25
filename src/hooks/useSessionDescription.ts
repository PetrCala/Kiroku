import {timestampToDateString} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import {calculateTotalUnits, getSessionDay} from '@libs/DrinkingSessionUtils';
import {getSessionDisplayName} from '@libs/SessionName';
import {formatDay} from '@libs/ZonedTime';
import type {DrinkingSession} from '@src/types/onyx';
import useCurrentUserPreferences from './useCurrentUserPreferences';
import useLocalize from './useLocalize';
import useToday from './useToday';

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
  const day = getSessionDay(session);
  const today = timestampToDateString(useToday());
  const isThisYear = day.slice(0, 4) === today.slice(0, 4);

  return {
    name: getSessionDisplayName(session),
    day: formatDay(
      day,
      translate(
        isThisYear ? 'sessionMenu.dayFormat' : 'sessionMenu.dayWithYearFormat',
      ),
      DateUtils.getDateFnsLocale(preferredLocale),
    ),
    units: `${unitCount} ${translate('sessionNumbers.units', {unitCount})}`,
  };
}

export default useSessionDescription;
export type {SessionDescription};
