import {calculateTotalUnits} from '@libs/DrinkingSessionUtils';
import formatSessionDay from '@libs/formatSessionDay';
import {getSessionDisplayName} from '@libs/SessionName';
import type {DrinkingSession} from '@src/types/onyx';
import useCurrentUserPreferences from './useCurrentUserPreferences';
import useLocalize from './useLocalize';
import useOwnDayStartHour from './useOwnDayStartHour';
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
  const today = useToday();
  const dayStartHour = useOwnDayStartHour();

  return {
    name: getSessionDisplayName(session, dayStartHour),
    day: formatSessionDay(
      session,
      dayStartHour,
      today,
      translate,
      preferredLocale,
    ),
    units: `${unitCount} ${translate('sessionNumbers.units', {unitCount})}`,
  };
}

export default useSessionDescription;
export type {SessionDescription};
