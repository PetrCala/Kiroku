/** Where the calendar and the numbers next to it begin and end. */
import minBy from 'lodash/minBy';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {DateString, Timestamp} from '@src/types/onyx/OnyxCommon';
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
 * @param today When today began on this device (`useToday`).
 * @param liveSession The running session, which the list may not have yet.
 */
function getLastCalendarDay(
  today: Timestamp,
  sessions: DrinkingSessionList | null | undefined,
  liveSession?: DrinkingSession,
): DateString {
  const now = Date.now();
  const candidates = getStartedSessions(sessions);
  if (liveSession) {
    candidates.push(liveSession);
  }
  let lastDay = formatDate(new Date(today));
  candidates.forEach(session => {
    // Clocks are at most 26 hours apart, so a session on a later day than today
    // began two hours before today at the earliest. That spares the history.
    const isRecent =
      session.start_time >= today - MS_PER_DAY && session.start_time <= now;
    if (!isRecent) {
      return;
    }
    const day = getSessionDay(session);
    if (day > lastDay) {
      lastDay = day;
    }
  });
  return lastDay;
}

/**
 * The first day the user tracked, or `undefined` when nothing tells. The account
 * keeps the instant of the first session but not where it was, and there it can
 * have been the day before, so the oldest session on the device counts too.
 *
 * @param earliestSessionAt The account's `earliest_session_at`.
 */
function getTrackingStartDay(
  earliestSessionAt: Timestamp | undefined,
  sessions: DrinkingSessionList | null | undefined,
): DateString | undefined {
  const oldestSession = minBy(getStartedSessions(sessions), 'start_time');
  const sessionDay = oldestSession && getSessionDay(oldestSession);
  if (earliestSessionAt === undefined) {
    return sessionDay;
  }
  const accountDay = formatDate(new Date(earliestSessionAt));
  return sessionDay && sessionDay < accountDay ? sessionDay : accountDay;
}

export {getLastCalendarDay, getTrackingStartDay};
