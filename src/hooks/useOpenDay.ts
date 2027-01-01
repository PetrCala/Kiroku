import {useCallback} from 'react';
import {getDaySessions} from '@libs/HomeDayMenu';
import * as LiveSessionCache from '@libs/LiveSessionCache';
import openOwnSession from '@libs/openOwnSession';
import * as DS from '@userActions/DrinkingSession';
import type {DrinkingSessionList, SessionOpenedFrom} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import useFeatureFlag from './useFeatureFlag';
import {useIsLeavingLiveSession} from './useIsLeavingSession';
import useStartEditSessionForDate from './useStartEditSessionForDate';

type UseOpenDayParams = {
  /** The user's own sessions */
  sessions: DrinkingSessionList | null | undefined;

  /** The hour the user's day starts at */
  dayStartHour: DayStartHour;

  /** Shows the sessions of a day that has several, to pick one from */
  onOpenList: (day: DateString) => void;
};

/**
 * What adding to one of the user's own days opens, wherever they ask for it: the
 * start button, a tap or a hold in the calendar (docs/home-day-menu.md, 1.2).
 *  - no session yet: a new one dated to the day,
 *  - exactly one: that session,
 *  - several: the day's list.
 *
 * The live session is read when the day is opened. A calendar passes the
 * returned function to every cell, and one that changed with each drink would
 * draw the whole grid again.
 */
function useOpenDay({
  sessions,
  dayStartHour,
  onOpenList,
}: UseOpenDayParams): (day: DateString, openedFrom: SessionOpenedFrom) => void {
  const isDayMenuEnabled = useFeatureFlag('HOME_DAY_MENU');
  const isLeavingLiveSession = useIsLeavingLiveSession();
  const startEditSessionForDate = useStartEditSessionForDate();

  return useCallback(
    (day: DateString, openedFrom: SessionOpenedFrom) => {
      const liveSession = isDayMenuEnabled ? LiveSessionCache.get() : undefined;
      const entries = Object.entries(
        getDaySessions(day, sessions, liveSession, dayStartHour),
      );
      if (entries.length === 0) {
        startEditSessionForDate(day, openedFrom);
        return;
      }
      if (entries.length > 1) {
        onOpenList(day);
        return;
      }
      const [sessionId, session] = entries[0];
      if (isDayMenuEnabled && session.ongoing) {
        // One the user is leaving is over for them: its live screen would only
        // close again.
        const isLeaving = isLeavingLiveSession && sessionId === liveSession?.id;
        openOwnSession(
          sessionId,
          isLeaving ? {...session, ongoing: false} : session,
          liveSession?.ongoing ? liveSession.id : undefined,
        );
        return;
      }
      DS.navigateToEditSessionScreen(sessionId, session).catch(() => {});
    },
    [
      sessions,
      dayStartHour,
      onOpenList,
      isDayMenuEnabled,
      isLeavingLiveSession,
      startEditSessionForDate,
    ],
  );
}

export default useOpenDay;
