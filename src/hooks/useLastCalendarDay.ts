import {useMemo} from 'react';
import {getLastCalendarDay} from '@libs/CalendarBounds';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import useToday from './useToday';

/**
 * `getLastCalendarDay`, kept up to date as the days go by.
 *
 * @param dayStartHour The hour the day of the sessions' owner starts at. Today
 * is the reader's own.
 */
function useLastCalendarDay(
  sessions: DrinkingSessionList | null | undefined,
  liveSession: DrinkingSession | undefined,
  dayStartHour: DayStartHour,
): DateString {
  const today = useToday();
  return useMemo(
    () => getLastCalendarDay(today, sessions, liveSession, dayStartHour),
    [today, sessions, liveSession, dayStartHour],
  );
}

export default useLastCalendarDay;
