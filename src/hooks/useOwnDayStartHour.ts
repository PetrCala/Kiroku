import {useSyncExternalStore} from 'react';
import {getOwnDayStartHour, subscribe} from '@libs/DayBoundary';
import type {DayStartHour} from '@src/types/onyx/Preferences';

/** The hour the signed-in user's day starts at, for what is only ever theirs. */
function useOwnDayStartHour(): DayStartHour {
  return useSyncExternalStore(subscribe, getOwnDayStartHour);
}

export default useOwnDayStartHour;
