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

// eslint-disable-next-line import/prefer-default-export
export {setDayStartHour};
