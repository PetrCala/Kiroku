/** Where the calendar and the numbers next to it begin and end. */
import min from 'lodash/min';
import minBy from 'lodash/minBy';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {DateString, Timestamp} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import {formatDate} from './DataHandling';
import {getSessionDay} from './DrinkingSessionUtils';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * The sessions that have a start. A partial echo from the server can leave one
 * without, and it stays on the device.
 */
function getStartedSessions(
  sessions: DrinkingSessionList | null | undefined,
): DrinkingSession[] {
  return Object.values(sessions ?? {}).filter(session =>
    Number.isFinite(Number(session?.start_time)),
  );
}

/**
 * The last day the calendar and the current month's numbers reach to: today on
 * this device, or a later day that a session has already begun on where it took
 * place. Further east it can be tomorrow already.
 *
 * @param today Today on this device (`useToday`).
 * @param liveSession The running session, which the list may not have yet.
 * @param dayStartHour The hour the day of the sessions' owner starts at.
 */
function getLastCalendarDay(
  today: Timestamp,
  sessions: DrinkingSessionList | null | undefined,
  liveSession: DrinkingSession | undefined,
  dayStartHour: DayStartHour,
): DateString {
  const now = Date.now();
  const candidates = getStartedSessions(sessions);
  if (liveSession) {
    candidates.push(liveSession);
  }
  let lastDay = formatDate(new Date(today));
  candidates.forEach(session => {
    // Clocks are at most 26 hours apart, and the reader's day can start up to 12
    // hours later than the owner's. So a session on a later day than today began
    // in the last 38 hours. Two days spare the history.
    const isRecent =
      session.start_time >= now - 2 * MS_PER_DAY && session.start_time <= now;
    if (!isRecent) {
      return;
    }
    const day = getSessionDay(session, dayStartHour);
    if (day > lastDay) {
      lastDay = day;
    }
  });
  return lastDay;
}

/**
 * The day of the first of `sessions`. An entry for Saturday starts at its
 * midnight, before a session from 01:30 that's still Friday's, so with another
 * day start hour every session close to the oldest one can be the first.
 */
function getFirstSessionDay(
  sessions: DrinkingSession[],
  dayStartHour: DayStartHour,
): DateString | undefined {
  const oldest = minBy(sessions, 'start_time');
  if (!oldest) {
    return undefined;
  }
  const candidates =
    dayStartHour === CONST.DAY_BOUNDARY.MIDNIGHT
      ? [oldest]
      : sessions.filter(
          session => session.start_time - oldest.start_time < MS_PER_DAY,
        );
  return min(candidates.map(session => getSessionDay(session, dayStartHour)));
}

/**
 * The first day the user tracked, or `undefined` when nothing tells. The account
 * keeps the instant of the first session but not where it was, and there it can
 * have been the day before, so the oldest session on the device counts too.
 *
 * @param earliestSessionAt The account's `earliest_session_at`. It doesn't say
 * what kind of session that was, so its date counts as it is.
 * @param dayStartHour The hour the day of the sessions' owner starts at.
 */
function getTrackingStartDay(
  earliestSessionAt: Timestamp | undefined,
  sessions: DrinkingSessionList | null | undefined,
  dayStartHour: DayStartHour,
): DateString | undefined {
  const sessionDay = getFirstSessionDay(
    getStartedSessions(sessions),
    dayStartHour,
  );
  if (earliestSessionAt === undefined) {
    return sessionDay;
  }
  const accountDay = formatDate(new Date(earliestSessionAt));
  return sessionDay && sessionDay < accountDay ? sessionDay : accountDay;
}

export {getLastCalendarDay, getTrackingStartDay};
