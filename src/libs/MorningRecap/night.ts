import type {DrinkingSessionId} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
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
 * One session with the drinks of both copies, and everything else as it's
 * stored. `undefined` when it isn't stored (deleted, or never answered by the
 * server) or only a piece of it is, without a start.
 *
 * Whatever the recap shows, asks or saves goes by this, never by one copy.
 */
function getRecapNight(
  {stored, live}: RecapSessions,
  sessionId: DrinkingSessionId,
): RecapNight | undefined {
  const session = stored?.[sessionId];
  if (!session || !Number.isFinite(session.start_time)) {
    return undefined;
  }
  return {
    ...session,
    id: sessionId,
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

export {getRecapNight, isRecapNightRunning};
