import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';
import {READ_COMMANDS} from './API/types';
import {getOwnDayStartHour} from './DayBoundary';
import {getDeviceTimezone} from './TimezoneUtils';
import {getDay} from './ZonedTime';

/**
 * How far back `cachedDrinkingSessions[uid]` reaches on this device.
 *
 * App open no longer ships the whole history (RFC §10): `GET /v1/app/open`
 * takes a `sessionsFrom` floor, so the boot waits for the recent months only.
 * The rest is read right behind it (`OwnSessionHistorySync`), and until that
 * lands a screen widens on demand, through the calendar's month windows
 * (`useDrinkingSessionsFetch`) and the feed's pages (`useSessionFeed`). All of
 * these merge into that one map. App open reaches up to now, and every read
 * behind it stops where the map already reaches (the floor, or the oldest
 * session held), so the map is a contiguous run from the newest session down
 * to a floor, kept per user in `SESSIONS_LOADED_FROM`.
 *
 * The floor is written by `getLoadedFromUpdates`, in the SAME Onyx batch as the
 * sessions it describes, and never when a request is sent. So a read that
 * failed or was discarded offline records nothing, and a snapshot that lands
 * after a deeper read (and replaces the map with a shallower one) moves the
 * floor back up, which tells the screen showing those months to read them
 * again.
 *
 * A friend's sessions have a floor of the same kind. At 0 it says that nothing
 * older is left to look for (`useOlderFriendSessions`).
 *
 * The map and its floor are kept from one launch to the next. Whether the
 * sessions older than app open's window may stay, and when a floor left by the
 * last launch still counts, is `SessionHistory`'s to say.
 */
let loadedFromByUser: Record<UserID, number> = {};
Onyx.connectWithoutView({
  key: ONYXKEYS.SESSIONS_LOADED_FROM,
  callback: value => {
    loadedFromByUser = value ?? {};
  },
});

const WINDOW_MARGIN_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Where a window over the last `monthsBack` months starts, on the user's own
 * sessions and on a friend's: two days before the first of its oldest month.
 *
 * The server goes by the instant and the calendar by the day where the session
 * took place, and the first of a month begins up to 26 hours apart around the
 * world. Without the margin a session on it further east would be left out,
 * and the calendar would show its day as one without a drink. Somebody's day
 * can start later than midnight and never earlier, so that needs no more margin.
 *
 * Which month it is now goes by "today" (`useToday`), since the calendar counts
 * its months back from there: before the user's day starts on the 1st it's still
 * the month before. The floor itself is counted from midnight in UTC, so it
 * stays put while the device travels: the history is only kept under a window
 * that hasn't moved (`SessionHistory`).
 */
function getWindowFrom(monthsBack: number, now: Date = new Date()): number {
  const today = getDay(
    now.getTime(),
    getDeviceTimezone(),
    getOwnDayStartHour(),
  );
  const [year, month] = today.split('-').map(Number);
  return Date.UTC(year, month - 1 - monthsBack, 1) - WINDOW_MARGIN_MS;
}

/**
 * The app-open floor: `SESSIONS_INITIAL_FETCH_MONTHS` back, the same window the
 * calendar's first friend fetch uses, so Home's compact calendar, its month
 * overview and their look-ahead buffer are all covered by the snapshot.
 *
 * App open asks for this whatever the device already holds. What stays below
 * it is decided when the answer arrives (`SessionHistory`).
 */
function getBootSessionsFrom(now: Date = new Date()): number {
  return getWindowFrom(CONST.SESSIONS_INITIAL_FETCH_MONTHS, now);
}

/** How far back the user's map reaches, `undefined` when that is not known. */
function getLoadedFrom(userID: UserID): number | undefined {
  return loadedFromByUser[userID];
}

/**
 * The floor to ask a re-baseline in the middle of a run for (a reconnect the
 * server answers in full): the boot floor, or deeper when the device has
 * already loaded further back, so the replace never drops history the calendar
 * or the feed is showing. With the whole history on the device that is all of
 * it: a full answer to a reconnect means the server could not replay what the
 * device missed, so the older sessions have to come again anyway.
 */
function getSnapshotSessionsFrom(
  userID: UserID | undefined,
  now: Date = new Date(),
): number {
  const boot = getBootSessionsFrom(now);
  const loadedFrom = userID ? loadedFromByUser[userID] : undefined;
  return loadedFrom === undefined ? boot : Math.min(boot, loadedFrom);
}

/**
 * Whether the signed-in user's sessions from `from` on need a read of their
 * own. The boot window is app open's to deliver, so only what is older than it
 * AND older than what the map already reaches does.
 */
function needsOwnSessionsRead(
  from: number,
  loadedFrom: number | undefined,
  now: Date = new Date(),
): boolean {
  return (
    from < getBootSessionsFrom(now) &&
    (loadedFrom === undefined || from < loadedFrom)
  );
}

/**
 * Where a read of the signed-in user's own older sessions stops (`before`,
 * exclusive): the floor the map already reaches, or the boot floor while app
 * open has not answered yet. Everything newer is app open's to deliver, and
 * an own read that carried it could undo a session write made while it was in
 * flight (Kiroku#1917; see `DrinkingSession.ownSessionsReadParams`).
 */
function getOwnSessionsReadBefore(
  userID: UserID,
  now: Date = new Date(),
): number {
  return loadedFromByUser[userID] ?? getBootSessionsFrom(now);
}

/** Whether a response merges sessions into the user's map (not an eviction). */
function carriesSessions(response: Response, userID: UserID): boolean {
  return !!response.onyxData?.some(
    update =>
      update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS &&
      !!(update.value as Record<UserID, unknown> | null)?.[userID],
  );
}

/** Whether a response drops the user's map: they may no longer be read. */
function evictsSessions(response: Response, userID: UserID): boolean {
  return !!response.onyxData?.some(
    update =>
      update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS &&
      (update.value as Record<UserID, unknown> | null)?.[userID] === null,
  );
}

function loadedFromUpdate(
  userID: UserID,
  loadedFrom: number | null,
): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.SESSIONS_LOADED_FROM,
    value: {[userID]: loadedFrom},
  };
}

/** What a read of a user's sessions covers: from `from` up to `before`. */
type ReadReach = {
  userID: UserID;
  from: number;

  /** Exclusive. `undefined` means up to now. */
  before: number | undefined;
};

/**
 * What a month window or a feed page that merged sessions into a user's map
 * covers. `undefined` for any other response, and for one that merged none.
 */
function getReadReach(
  request: Request,
  response: Response,
): ReadReach | undefined {
  const data = request.data ?? {};
  const userID = data.userID as UserID | undefined;
  if (!userID || !carriesSessions(response, userID)) {
    return undefined;
  }
  const before = data.before as number | undefined;
  if (request.command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
    return {userID, from: Number(data.from), before};
  }
  if (
    request.command === READ_COMMANDS.OPEN_SESSIONS_PAGE &&
    response.sessionsPage
  ) {
    return {userID, from: response.sessionsPage.nextCursor ?? 0, before};
  }
  return undefined;
}

/**
 * The floor updates a successful response establishes, to be applied together
 * with its `onyxData`.
 *
 * - A full snapshot (`replacedUserIDs`) REPLACES the map, so it sets the floor
 *   to the one it was asked for (0 when it carried the whole history). Not
 *   used for a snapshot that keeps the older sessions: their floor stays.
 * - A month window or a feed page MERGES older sessions, so it only deepens.
 *   Either counts only when it reaches up to where the map already ends
 *   (`before` at or above the floor); otherwise there may be a gap above it,
 *   for example when app open replaced the map while the read was in flight.
 * - A refused read drops a friend's map, and its floor goes with it. If they
 *   can be read again later, their history starts over.
 */
function getLoadedFromUpdates(
  request: Request,
  response: Response,
  replacedUserIDs: UserID[],
): OnyxUpdate[] {
  if (replacedUserIDs.length > 0) {
    const sessionsFrom = request.data?.sessionsFrom;
    const loadedFrom = typeof sessionsFrom === 'number' ? sessionsFrom : 0;
    return replacedUserIDs.map(userID => loadedFromUpdate(userID, loadedFrom));
  }

  const reach = getReadReach(request, response);
  if (!reach) {
    const userID = request.data?.userID as UserID | undefined;
    return userID &&
      loadedFromByUser[userID] !== undefined &&
      evictsSessions(response, userID)
      ? [loadedFromUpdate(userID, null)]
      : [];
  }
  const current = loadedFromByUser[reach.userID];
  const leavesGap =
    reach.before !== undefined &&
    (current === undefined || current > reach.before);
  return leavesGap
    ? []
    : [
        loadedFromUpdate(
          reach.userID,
          Math.min(current ?? reach.from, reach.from),
        ),
      ];
}

export {
  getWindowFrom,
  getBootSessionsFrom,
  getLoadedFrom,
  getSnapshotSessionsFrom,
  getOwnSessionsReadBefore,
  needsOwnSessionsRead,
  getReadReach,
  getLoadedFromUpdates,
};
export type {ReadReach};
