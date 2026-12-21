import {startOfMonth, subMonths} from 'date-fns';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';
import {READ_COMMANDS} from './API/types';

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

/**
 * The app-open floor: the start of the month `SESSIONS_INITIAL_FETCH_MONTHS`
 * back, the same window the calendar's first friend fetch uses, so Home's
 * compact calendar, its month overview and their look-ahead buffer are all
 * covered by the snapshot.
 *
 * App open asks for this whatever the device already holds. What stays below
 * it is decided when the answer arrives (`SessionHistory`).
 */
function getBootSessionsFrom(now: Date = new Date()): number {
  return startOfMonth(
    subMonths(now, CONST.SESSIONS_INITIAL_FETCH_MONTHS),
  ).getTime();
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

function loadedFromUpdate(userID: UserID, loadedFrom: number): OnyxUpdate {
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
    return [];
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
  getBootSessionsFrom,
  getLoadedFrom,
  getSnapshotSessionsFrom,
  getOwnSessionsReadBefore,
  needsOwnSessionsRead,
  getReadReach,
  getLoadedFromUpdates,
};
export type {ReadReach};
