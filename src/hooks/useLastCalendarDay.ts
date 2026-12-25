import {useMemo} from 'react';
import {getLastCalendarDay} from '@libs/CalendarBounds';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import useToday from './useToday';

/** `getLastCalendarDay`, kept up to date as the days go by. */
function useLastCalendarDay(
  sessions: DrinkingSessionList | null | undefined,
  liveSession?: DrinkingSession,
): DateString {
  const today = useToday();
  return useMemo(
    () => getLastCalendarDay(today, sessions, liveSession),
    [today, sessions, liveSession],
  );
}

export default useLastCalendarDay;
