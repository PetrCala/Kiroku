/**
 * What another day start would do to the user's own sessions, before they
 * choose it (docs/day-boundary.md). Nothing here changes anything.
 */
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {DrinkingSessionId} from '@src/types/onyx/DrinkingSession';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import {getSessionTimezone} from './DrinkingSessionUtils';
import {getDayOfSession} from './SessionDay';

/** A session that is on another day when the day starts at another hour. */
type MovedSession = {
  sessionId: DrinkingSessionId;
  session: DrinkingSession;

  /** The day it's on now */
  from: DateString;

  /** The day it would be on */
  to: DateString;
};

/**
 * The sessions that change day when the day starts at `to` instead of `from`,
 * newest first. Only sessions logged live can: one entered afterwards keeps its
 * date. Goes over the sessions it's given, so one the device hasn't loaded yet
 * isn't in it.
 */
function getMovedSessions(
  sessions: DrinkingSessionList | null | undefined,
  {from, to}: {from: DayStartHour; to: DayStartHour},
): MovedSession[] {
  return Object.entries(sessions ?? {})
    .filter(([, session]) => Number.isFinite(Number(session?.start_time)))
    .map(([sessionId, session]) => {
      const timezone = getSessionTimezone(session);
      return {
        sessionId,
        session,
        from: getDayOfSession(session, timezone, from),
        to: getDayOfSession(session, timezone, to),
      };
    })
    .filter(moved => moved.from !== moved.to)
    .sort((a, b) => b.session.start_time - a.session.start_time);
}

/** The hour as the app writes a time: "06:00". */
function formatDayStartHour(hour: DayStartHour): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export {formatDayStartHour, getMovedSessions};
export type {MovedSession};
