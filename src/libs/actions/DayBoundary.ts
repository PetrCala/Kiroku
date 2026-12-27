import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DayBoundaryIntroClosed} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import {updatePreferences} from './Preferences';

/**
 * Choose the hour the user's day starts at. Every day on screen follows at once,
 * history included: a session's day is worked out when it's shown and never
 * stored. If the server refuses it, the hour goes back and the user is told.
 */
function setDayStartHour(hour: DayStartHour): Promise<void> {
  return updatePreferences({day_start_hour: hour});
}

/**
 * Remember that the popup was closed without a choice. Only this device knows,
 * because the user hasn't said anything about their days yet: the popup may ask
 * again later (`isDayBoundaryIntroDue`).
 *
 * @param before What this device remembered until now
 */
function rememberDayBoundaryIntroClosed(
  before: DayBoundaryIntroClosed | undefined,
): Promise<void> {
  return Onyx.merge(ONYXKEYS.DAY_BOUNDARY_INTRO_CLOSED, {
    at: Date.now(),
    count: (before?.count ?? 0) + 1,
  });
}

export {rememberDayBoundaryIntroClosed, setDayStartHour};
