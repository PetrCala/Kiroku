import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {RecapNight, RecapSessions} from './types';

function getStamp(entry: SessionEntry): number {
  return entry.edited_at ?? entry.created_at ?? 0;
}

/** Of two versions of one drink, the newer. A removal is final. */
function pickNewer(stored: SessionEntry, live: SessionEntry): SessionEntry {
  if (!!stored.deleted !== !!live.deleted) {
    return stored.deleted ? stored : live;
  }
  return getStamp(live) > getStamp(stored) ? live : stored;
}

/**
 * The drinks of both copies put together. Either one alone can lack a drink:
 * the live copy one logged on another device, the stored copy one the server
 * hasn't answered yet. Removed drinks stay in, marked as removed.
 */
function combineEntries(
  stored: SessionEntries = {},
  live: SessionEntries = {},
): SessionEntries {
  const combined: SessionEntries = {...stored};
  Object.entries(live).forEach(([id, entry]) => {
    const other = stored[id];
    combined[id] = other ? pickNewer(other, entry) : entry;
  });
  return combined;
}

/**
 * The live session with what another tab of the browser did to its drinks.
 *
 * `live` is the copy the taps go by (`LiveSessionCache`). While its session runs
 * it takes nothing from outside its own tab. `buffer` is what Onyx holds, which
 * the tabs share. That one can be a moment behind the taps in this tab, so of
 * two versions as new as each other the live one stays.
 */
function withDrinksFromOtherTabs(
  live: DrinkingSession | undefined,
  buffer: DrinkingSession | undefined,
): DrinkingSession | undefined {
  if (!live || !buffer || live.id !== buffer.id) {
    return live;
  }
  return {...live, entries: combineEntries(live.entries, buffer.entries)};
}

/**
 * When a stored session started, or `undefined` for one that isn't stored or
 * only in pieces, without a start.
 *
 * The live copy's start wins. One moved on this device reaches the stored copy
 * only with the server's answer, and the save sends the start along with the
 * end, so an older one would undo the change.
 */
function getRecapStart(
  {stored, live}: RecapSessions,
  sessionId: DrinkingSessionId,
): Timestamp | undefined {
  const start = stored?.[sessionId]?.start_time;
  if (!Number.isFinite(start)) {
    return undefined;
  }
  return live?.id === sessionId && Number.isFinite(live.start_time)
    ? live.start_time
    : start;
}

/**
 * One session with the drinks of both copies and the start of the live one.
 * Everything else is as stored. `undefined` when it isn't stored (deleted, or
 * never answered by the server) or only a piece of it is, without a start.
 *
 * Whatever the recap shows, asks or saves goes by this, never by one copy.
 */
function getRecapNight(
  sessions: RecapSessions,
  sessionId: DrinkingSessionId,
): RecapNight | undefined {
  const {stored, live} = sessions;
  const session = stored?.[sessionId];
  const start = getRecapStart(sessions, sessionId);
  if (!session || start === undefined) {
    return undefined;
  }
  return {
    ...session,
    id: sessionId,
    start_time: start,
    entries: combineEntries(
      session.entries,
      live?.id === sessionId ? live.entries : undefined,
    ),
  };
}

/** Whether both copies say the session is still running. */
function isRecapNightRunning(
  {stored, live}: RecapSessions,
  sessionId: DrinkingSessionId,
): boolean {
  return (
    stored?.[sessionId]?.ongoing === true &&
    live?.id === sessionId &&
    live.ongoing === true
  );
}

export {
  getRecapNight,
  getRecapStart,
  isRecapNightRunning,
  withDrinksFromOtherTabs,
};
