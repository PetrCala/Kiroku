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
 * these merge into that one map. Every one of those reads is anchored at "now"
 * or at the oldest session already held, so the map is a contiguous run from
 * the newest session down to a floor, kept per user in `SESSIONS_LOADED_FROM`.
 *
 * The floor is written by `getLoadedFromUpdates`, in the SAME Onyx batch as the
 * sessions it describes, and never when a request is sent. So a read that
 * failed or was discarded offline records nothing, and a snapshot that lands
 * after a deeper read (and replaces the map with a shallower one) moves the
 * floor back up, which tells the screen showing those months to read them
 * again. It is cleared on every cold launch.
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
 */
function getBootSessionsFrom(now: Date = new Date()): number {
  return startOfMonth(
    subMonths(now, CONST.SESSIONS_INITIAL_FETCH_MONTHS),
  ).getTime();
}

/**
 * The floor to ask a full re-baseline for: the boot floor, or deeper when the
 * device has already loaded further back, so the replace never drops history
 * the calendar or the feed is showing.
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
 * open has not answered yet. Everything newer is app open's to deliver.
 *
 * The bound is what keeps such a read from undoing a write. Its answer is
 * merged into the map whenever it lands, and nothing orders it after a write
 * made while it was in flight. Without the bound it carried the live and the
 * recent sessions as the server held them when the read was sent, so ending a
 * session in that window put it back as ongoing, and Home adopted it into the
 * live buffer again (Kiroku#1917).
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

/**
 * The floor updates a successful response establishes, to be applied together
 * with its `onyxData`.
 *
 * - A full snapshot (`replacedUserIDs`) REPLACES the map, so it sets the floor
 *   to the one it was asked for (0 when it carried the whole history).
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
  const data = request.data ?? {};

  if (replacedUserIDs.length > 0) {
    const sessionsFrom =
      typeof data.sessionsFrom === 'number' ? data.sessionsFrom : 0;
    return replacedUserIDs.map(userID =>
      loadedFromUpdate(userID, sessionsFrom),
    );
  }

  const userID = data.userID as UserID | undefined;
  if (!userID || !carriesSessions(response, userID)) {
    return [];
  }
  const current = loadedFromByUser[userID];
  const deepenTo = (from: number) => [
    loadedFromUpdate(userID, Math.min(current ?? from, from)),
  ];
  const before = data.before as number | undefined;
  const leavesGap =
    before !== undefined && (current === undefined || current > before);

  if (request.command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
    return leavesGap ? [] : deepenTo(Number(data.from));
  }

  if (
    request.command === READ_COMMANDS.OPEN_SESSIONS_PAGE &&
    response.sessionsPage
  ) {
    return leavesGap ? [] : deepenTo(response.sessionsPage.nextCursor ?? 0);
  }

  return [];
}

export {
  getBootSessionsFrom,
  getSnapshotSessionsFrom,
  getOwnSessionsReadBefore,
  needsOwnSessionsRead,
  getLoadedFromUpdates,
};
