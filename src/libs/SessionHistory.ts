import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  SessionsHistoryBaseline,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';
import * as NumberUtils from './NumberUtils';
import * as SessionWindow from './SessionWindow';

/**
 * What lets the signed-in user's session history stay on the device from one
 * launch to the next, so that a cold start does not download it again.
 *
 * The map and its floor (`SessionWindow`) are kept across launches. App open
 * still asks for its window every time, and its snapshot is still the truth
 * for that window. What the snapshot does to the sessions OLDER than its
 * window depends on whether the device can show they are still current
 * (`planKeptHistory`):
 *
 * - It can: the snapshot replaces its own window and the older sessions stay.
 *   The floor stays where it was.
 * - It cannot, for any reason: the snapshot replaces the whole map, as the
 *   server sent it. The floor goes up to the snapshot's, and the older
 *   sessions are read again.
 *
 * "Still current" is never read off the device alone. The answer carries the
 * user's update counter (`lastUpdateID`), which every session write moves. The
 * older sessions stay only when the device holds the data of every update up
 * to that counter, counted from the update the history was rebuilt at
 * (`SESSIONS_HISTORY_BASELINE`). A session edited or deleted on another device
 * while this one was closed moves the counter with nothing on the device to
 * show for it, and the history is read again.
 *
 * What the device holds is told by `SESSIONS_STORED_UPDATE_RANGES`. An update
 * that arrives with its own data (the answer to a write, a push) records the
 * range of updates that data covers, once it is stored. Two things are not
 * used for this:
 *
 * - The id `OnyxUpdates` keeps of the last update applied. It moves BEFORE the
 *   data is stored: a write's answer waits in `QueuedOnyxUpdates` until the
 *   request queue has drained. An app killed in between keeps the answer, and
 *   has the id and not the data until the queue next drains.
 * - A replay of the server's log (`GET /v1/updates`, a reconnect answered from
 *   the log). The log is best effort: an update whose log entry was never
 *   written, or was trimmed while the replay was read, is skipped without a
 *   word, and the answer is stamped as complete all the same. Its data is
 *   applied, and the updates it spans stay unaccounted for.
 *
 * On top of that the history must have been rebuilt on this device, for this
 * user, not too long ago and with the window the snapshot has now, and the
 * snapshot must list exactly the recent sessions the device holds. All of this
 * only decides whether to read again. None of it stands in for the data.
 *
 * ## Why the window may not move
 *
 * The server reads the counter and the sessions of an app-open answer side by
 * side, so a write that lands between the two can be counted in the answer and
 * missing from its sessions. For a session inside the window that mends
 * itself: the next app open replaces it. It must not be how a session comes to
 * rest BELOW the window, where nothing replaces it. So the older sessions are
 * kept only under a snapshot with the same window as the one the history was
 * rebuilt with (`windowFrom`). They then all come from reads sent after that
 * rebuild's answer, which the server therefore answered after it had counted,
 * or from updates that arrived with their own data. The first launch after
 * the window moves, once a month, rebuilds.
 *
 * ## The order things are stored in
 *
 * Two records vouch for the sessions: the baseline and the ranges. Storage
 * writes each key of an Onyx batch on its own, on a phone on several threads
 * at once, so "the same batch" does not say which key is stored first when the
 * app is killed half way. A record that vouches is therefore never written in
 * the batch of the data it vouches for. What a response does is split in three
 * (`SessionsBookkeeping`), and `OnyxUpdates` has each part stored before it
 * starts the next:
 *
 * 1. `before`, what stops being true. A rebuild starts a new, empty baseline
 *    and empties the ranges. Data that may not match the server marks the
 *    baseline as suspect.
 * 2. `data`, the response's own data with the floor.
 * 3. `after`, what the stored data now proves: an update's range, a rebuild's
 *    baseline, a deeper floor in the baseline. Judged when it is written, so a
 *    claim whose ground has gone in the meantime is dropped.
 *
 * Killed between any two, the device holds less of these two records than
 * data, and reads the history again. Never the other way round. (Onyx reports
 * a write as stored at once when it changes nothing in its cache, even while
 * an identical earlier write is still on its way. `OnyxUpdates` therefore
 * counts a withdrawal as stored only when every earlier one is.)
 *
 * ## The floor across launches
 *
 * The floor in `SESSIONS_LOADED_FROM` stays in the batch of its sessions, for
 * the screens that read it while the app runs. That batch is not stored as one
 * either, so after a kill the floor on disk can say more than the sessions
 * next to it hold. The baseline has a floor of its own, lowered in step 3,
 * once the sessions down to it are stored. A cold start drops every floor the
 * baseline's does not match (`getConfirmedFloors`), as soon as it has read the
 * two from storage, where it used to drop them all. That leaves the device
 * where every launch started before the history was kept: nothing known about
 * how far the map reaches until app open answers. Until the drop lands, a
 * screen that is already up can see the floor the last run left.
 *
 * ## Data that may not match the server
 *
 * The update counter shows what the server changed. It cannot show that the
 * device wrote something else over a session. Three things can: a read of the
 * own sessions that an update overtook, an update applied ahead of answers
 * that were still waiting (so older data lands on top of newer), and the
 * rollback of a write the server refused. Each marks the baseline as suspect
 * before it is applied, when it touches a session that a later app open might
 * not carry. A session inside the window needs no mark: every app open
 * replaces it.
 */

// What the map holds, to tell which sessions a snapshot may leave in place.
let sessionsByUser: UserDrinkingSessionsList = {};
Onyx.connectWithoutView({
  key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
  callback: value => {
    sessionsByUser = value ?? {};
  },
});

let baseline: SessionsHistoryBaseline | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.SESSIONS_HISTORY_BASELINE,
  callback: value => {
    baseline = value ?? undefined;
  },
});

// The updates whose data is stored: the last update of each range, mapped to
// the update the range starts after.
let storedUpdateRanges: Record<string, number> = {};
Onyx.connectWithoutView({
  key: ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
  callback: value => {
    storedUpdateRanges = value ?? {};
  },
});

const DAY_IN_MS = 24 * 60 * 60 * 1000;

// The full snapshots this run has met. Tells an update whether a snapshot came
// in after it.
let snapshotCount = 0;

// How many updates from the user's log this run has applied, with the answers
// that changed a session without an update id of their own. Only to tell
// whether one was applied while a read was in flight (`getUpdateBookkeeping`),
// not what decides whether the history is kept. `OnyxUpdates` moves it the
// moment it applies one. It is not read back from Onyx, where the id of the
// last update applied shows up a moment later: a read answered in that moment
// would pass for one nothing had overtaken.
let appliedUpdateCount = 0;

/** What `OnyxUpdates` knows about the response being applied. */
type ResponseContext = {
  /** The users whose whole map the response replaces (a full snapshot) */
  replacedUserIDs: UserID[];

  /** The response's `lastUpdateID`, when it has one */
  lastUpdateID: number | undefined;

  /**
   * The update the response's data starts after, when the response carries
   * the data of updates from the user's log itself and names where they
   * start: the answer to a write. With `lastUpdateID` that is the range of
   * updates whose data it holds. `undefined` for everything else (a read, a
   * snapshot, a replay of the log, an answer whose data is skipped because it
   * was applied already).
   */
  previousUpdateID: number | undefined;

  /**
   * The response replays updates from the server's log. Its data is applied
   * like any update's, but nothing shows the replay is complete, so it has no
   * range to record, whatever it names.
   */
  isLogReplay: boolean;

  /** `getAppliedUpdateCount` as it stood before this response was counted */
  appliedUpdateCount: number;

  /**
   * The response is applied right away while answers of writes that arrived
   * before it still wait to be applied. Their older data lands on top of it.
   */
  isAheadOfQueue: boolean;
};

/** The same for a push, which has no request. */
type PushContext = Pick<
  ResponseContext,
  'lastUpdateID' | 'previousUpdateID' | 'isAheadOfQueue'
>;

/** A baseline with every field in place: one that vouches for a history. */
type VouchedHistory = {
  rebuild: string;
  userID: UserID;
  at: number;
  updateID: number;
  windowFrom: number;
  floor: number;
};

/** A snapshot that leaves the user's older sessions in place. */
type KeptHistory = {
  /** The sessions the snapshot replaces or drops. Every other one stays. */
  replacedSessionIDs: string[];

  /** What the older sessions were kept on */
  vouched: VouchedHistory;
};

/**
 * What applying a response takes, in the order it has to reach storage. Each
 * part is stored before the next one starts (see the header).
 */
type SessionsBookkeeping = {
  /** What stops being true, withdrawn before the data changes */
  before: OnyxUpdate[];

  /**
   * The response's onyxData as it should be applied, with the floor. A read's
   * answer is applied as soon as `before` is stored, and this is called then:
   * the floor it sets is judged against what the map reaches at that moment.
   * A write's answer waits in the queue, and its data is put together when it
   * joins the queue. A snapshot's floor is the one it was asked for, and its
   * data names only the sessions it replaces, so nothing in it goes stale
   * while it waits.
   */
  data: () => OnyxUpdate[];

  /**
   * What the data proves once it is stored. Called then, and not before: it
   * reads the state of that moment, and returns nothing for a claim that no
   * longer holds.
   */
  after: () => OnyxUpdate[];
};

/**
 * How many updates from the user's log this run has applied. Every read of
 * the signed-in user's own sessions is stamped with it
 * (`updatesAppliedAtRead`), so its answer can be told from one that an update
 * overtook (see `getUpdateBookkeeping`).
 */
function getAppliedUpdateCount(): number {
  return appliedUpdateCount;
}

/** For `OnyxUpdates`, the moment it applies an update from the user's log. */
function noteAppliedUpdate(): void {
  appliedUpdateCount += 1;
}

/**
 * Whether `onyxData` writes to anyone's sessions. An answer that does counts
 * as an update for the reads in flight (`noteAppliedUpdate`) even when it
 * brought no update id: the server sends a write's data without one when it
 * could not publish the update. A shared session counts too: what its host
 * changes in it (`RepeatOvertakenRead`) may be in no one's own sessions.
 */
function touchesSessions(onyxData: OnyxUpdate[] | undefined): boolean {
  return !!onyxData?.some(
    ({key}) =>
      key === ONYXKEYS.CACHED_DRINKING_SESSIONS ||
      key.startsWith(ONYXKEYS.COLLECTION.SHARED_SESSION),
  );
}

/**
 * The floors in `SESSIONS_LOADED_FROM`, as a cold start finds them stored,
 * that the stored baseline confirms: its user's, when the two floors match.
 * Every other one is to be dropped before anything reads it (see "The floor
 * across launches" in the header).
 *
 * A baseline marked as suspect still confirms its floor. The mark says a
 * session may not match the server, not that the map reaches less far.
 */
function getConfirmedFloors(
  floors: Record<UserID, number> | undefined,
  storedBaseline: SessionsHistoryBaseline | undefined,
): Record<UserID, number> {
  const userID = storedBaseline?.userID;
  const floor = storedBaseline?.floor;
  if (
    userID === undefined ||
    typeof floor !== 'number' ||
    floors?.[userID] !== floor
  ) {
    return {};
  }
  return {[userID]: floor};
}

/**
 * The sessions a full snapshot carries for the user: the object merged after
 * the `null`. `undefined` when the response does not hold exactly one.
 */
function getSnapshotSessions(
  response: Response,
  userID: UserID,
): Record<string, unknown> | undefined {
  const found: Array<Record<string, unknown>> = [];
  response.onyxData?.forEach(update => {
    if (
      update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS ||
      update.onyxMethod !== Onyx.METHOD.MERGE
    ) {
      return;
    }
    const entry = (update.value as Record<UserID, unknown> | null)?.[userID];
    if (entry && typeof entry === 'object') {
      found.push(entry as Record<string, unknown>);
    }
  });
  return found.length === 1 ? found.at(0) : undefined;
}

/**
 * Whether the device holds the data of every update after `from` up to `to`,
 * going by the ranges stored with that data. Walks down from `to` one range at
 * a time until it is at or below `from`. No range ending at the update the
 * walk stands on means that update's data never reached storage here.
 */
function hasStoredUpdatesBetween(from: number, to: number): boolean {
  if (to < from) {
    // The counter went back. The ranges say nothing about how.
    return false;
  }
  let cursor = to;
  // Each step needs a stored range and lands strictly lower, so the walk ends.
  while (cursor > from) {
    const after = storedUpdateRanges[String(cursor)];
    if (typeof after !== 'number' || !(after < cursor)) {
      return false;
    }
    cursor = after;
  }
  return true;
}

/**
 * The record that the data of the updates after `after` up to `last` is
 * stored. To be written once that data is, and not in its batch. Nothing when
 * the two do not make a range.
 */
function getStoredUpdateRangeUpdates(
  after: number | undefined,
  last: number | undefined,
): OnyxUpdate[] {
  if (
    after === undefined ||
    last === undefined ||
    !Number.isInteger(after) ||
    !Number.isInteger(last) ||
    after < 0 ||
    last <= after
  ) {
    return [];
  }
  return [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
      value: {[String(last)]: after},
    },
  ];
}

/**
 * What the baseline vouches for about the user's history, or `undefined` when
 * it vouches for nothing: another user's, one whose rebuild was never
 * completed, one marked as suspect, or one with a field missing.
 */
function getVouchedHistory(userID: UserID): VouchedHistory | undefined {
  if (
    !baseline ||
    baseline.userID !== userID ||
    baseline.suspect !== undefined
  ) {
    return undefined;
  }
  const {rebuild, at, updateID, windowFrom, floor} = baseline;
  if (
    typeof rebuild !== 'string' ||
    typeof at !== 'number' ||
    !Number.isFinite(at) ||
    typeof updateID !== 'number' ||
    !Number.isInteger(updateID) ||
    typeof windowFrom !== 'number' ||
    !Number.isFinite(windowFrom) ||
    typeof floor !== 'number' ||
    !Number.isFinite(floor)
  ) {
    return undefined;
  }
  return {rebuild, userID, at, updateID, windowFrom, floor};
}

/**
 * Whether a full snapshot may leave the user's older sessions in place, and
 * if so, which sessions it replaces. `undefined` means it may not, and the
 * snapshot is applied as the server sent it: the whole map replaced.
 *
 * Every condition has to hold. Each one that fails means the older sessions
 * are read again, never that they are kept on a guess.
 *
 * 1. The snapshot is windowed, and the history the device vouches for reaches
 *    below its window. The map's own floor has to agree with the vouched one:
 *    it is written with its sessions and can be stored ahead of them, so on
 *    its own it proves nothing.
 * 2. This device rebuilt this user's history itself, less than
 *    `SESSIONS_HISTORY_MAX_AGE_DAYS` ago and with the window this snapshot
 *    has (`SESSIONS_HISTORY_BASELINE`; see "Why the window may not move" in
 *    the header). Not so after a reinstall, a sign-in, the first launch of a
 *    build that keeps history, the first launch of a new month, a rebuild the
 *    app was killed in, or data that may not match the server.
 * 3. The device holds the data of every update from the one the history was
 *    current at up to the server's update counter (`hasStoredUpdatesBetween`).
 *    Any session written elsewhere while the app was closed moved the counter
 *    past what the device holds. And the device must not hold an update past
 *    that counter: the snapshot would then put older data over newer.
 * 4. The snapshot lists exactly the recent sessions the device holds: none
 *    more, none fewer. A difference means the two are out of step in a way
 *    the counter did not show.
 *
 * What stays is every session from the floor up to the window that is not
 * flagged `ongoing`. A session below the floor is not part of the run the
 * floor describes (a read that landed under a gap), so it goes, as it would
 * have with the whole map.
 */
function planKeptHistory(
  request: Request,
  response: Response,
  userID: UserID,
  context: ResponseContext,
  now: number,
): KeptHistory | undefined {
  const sessionsFrom = request.data?.sessionsFrom;
  const vouched = getVouchedHistory(userID);
  if (
    typeof sessionsFrom !== 'number' ||
    sessionsFrom <= 0 ||
    !vouched ||
    SessionWindow.getLoadedFrom(userID) !== vouched.floor ||
    vouched.floor >= sessionsFrom ||
    vouched.windowFrom !== sessionsFrom
  ) {
    return undefined;
  }
  const {floor} = vouched;

  const maxAge = CONST.SESSIONS_HISTORY_MAX_AGE_DAYS * DAY_IN_MS;
  // A clock set back says nothing about the age, so it is not trusted.
  if (now < vouched.at || now - vouched.at >= maxAge) {
    return undefined;
  }

  const {lastUpdateID} = context;
  if (
    lastUpdateID === undefined ||
    !hasStoredUpdatesBetween(vouched.updateID, lastUpdateID) ||
    Object.keys(storedUpdateRanges).some(last => Number(last) > lastUpdateID)
  ) {
    return undefined;
  }

  const held = sessionsByUser[userID];
  const snapshot = getSnapshotSessions(response, userID);
  if (!held || !snapshot) {
    return undefined;
  }
  if (Object.keys(snapshot).some(sessionID => !(sessionID in held))) {
    return undefined;
  }

  const replacedSessionIDs: string[] = [];
  const isInStep = Object.entries(held).every(([sessionID, session]) => {
    if (sessionID in snapshot) {
      replacedSessionIDs.push(sessionID);
      return true;
    }
    const startTime: unknown = session?.start_time;
    if (
      typeof startTime !== 'number' ||
      !Number.isFinite(startTime) ||
      startTime >= sessionsFrom ||
      session.ongoing === true
    ) {
      // A session the snapshot should have carried, or one that cannot be
      // placed. The server does not hold it this way.
      return false;
    }
    if (startTime < floor) {
      replacedSessionIDs.push(sessionID);
    }
    return true;
  });

  return isInStep ? {replacedSessionIDs, vouched} : undefined;
}

/**
 * The response's onyxData with the kept user's snapshot turned from "replace
 * the whole map" into "replace these sessions": the `null` that clears the
 * user's map becomes a `null` per replaced session, and the merge that follows
 * puts the snapshot's sessions back. Nothing in the result names a session
 * that stays, so a change made to one while the batch waits to be applied is
 * not undone by it.
 */
function keepOlderSessions(
  onyxData: OnyxUpdate[],
  userID: UserID,
  kept: KeptHistory,
): OnyxUpdate[] {
  return onyxData.map(update => {
    if (
      update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS ||
      update.onyxMethod !== Onyx.METHOD.MERGE ||
      !update.value ||
      typeof update.value !== 'object'
    ) {
      return update;
    }
    const value = update.value as Record<UserID, unknown>;
    if (value[userID] !== null) {
      return update;
    }
    return {
      ...update,
      value: {
        ...value,
        [userID]: Object.fromEntries(
          kept.replacedSessionIDs.map(sessionID => [sessionID, null]),
        ),
      },
    } as OnyxUpdate;
  });
}

function baselineUpdate(
  onyxMethod: typeof Onyx.METHOD.SET | typeof Onyx.METHOD.MERGE,
  value: SessionsHistoryBaseline,
): OnyxUpdate {
  return {onyxMethod, key: ONYXKEYS.SESSIONS_HISTORY_BASELINE, value};
}

/**
 * Whether `onyxData` writes to a session that a later app open might not
 * carry, so that nothing would put it right again.
 *
 * App open replaces every session inside its window, and the window only
 * moves forward. A history rebuilt by now counts for
 * `SESSIONS_HISTORY_MAX_AGE_DAYS` at most, so a session that is still inside
 * the window that long from now is replaced by every app open that could keep
 * anything. Any other session is out of reach, and so is one whose start is
 * not known.
 */
function touchesSessionOutOfReach(
  onyxData: OnyxUpdate[] | undefined,
  now: number,
): boolean {
  const reach = SessionWindow.getBootSessionsFrom(
    new Date(now + CONST.SESSIONS_HISTORY_MAX_AGE_DAYS * DAY_IN_MS),
  );
  return !!onyxData?.some(update => {
    if (update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS) {
      return false;
    }
    const value: unknown = update.value;
    if (
      update.onyxMethod !== Onyx.METHOD.MERGE ||
      !value ||
      typeof value !== 'object'
    ) {
      // The whole key at once.
      return true;
    }
    return Object.entries(value).some(([userID, sessions]) => {
      if (!sessions || typeof sessions !== 'object') {
        // A user's whole map at once.
        return true;
      }
      return Object.entries(sessions as Record<string, unknown>).some(
        ([sessionID, session]) => {
          // Where the session is now, and where the data puts it.
          const startTimes: unknown[] = [
            sessionsByUser[userID]?.[sessionID]?.start_time,
            (session as {start_time?: unknown} | null)?.start_time,
          ].filter(startTime => startTime !== undefined);
          return (
            startTimes.length === 0 ||
            startTimes.some(
              startTime =>
                typeof startTime !== 'number' || !(startTime >= reach),
            )
          );
        },
      );
    });
  });
}

/** Marks the history as one that may not match the server (see the header). */
function getSuspectUpdates(isSuspect: boolean): OnyxUpdate[] {
  return isSuspect ? [baselineUpdate(Onyx.METHOD.MERGE, {suspect: true})] : [];
}

/**
 * What has to be stored before a refused write is rolled back with
 * `failureData`: the mark, when the rollback touches a session a later app
 * open might not carry. It puts back what the device held when the write was
 * made, and a change that arrived since is written over.
 *
 * For the request queue, which rolls back a write the server answered with a
 * 4xx by itself (`OnyxUpdates` has it wait for this). A refusal that comes
 * back as an answer goes through `getResponseBookkeeping`, to the same rule.
 */
function getRollbackMarkUpdates(
  failureData: OnyxUpdate[] | undefined,
  now: number = Date.now(),
): OnyxUpdate[] {
  return getSuspectUpdates(touchesSessionOutOfReach(failureData, now));
}

/**
 * A snapshot that keeps the older sessions. Nothing is withdrawn: what the
 * device vouched for still holds, and the snapshot only refreshes its window.
 * The floor is left alone too, since nothing below the window changes.
 *
 * Once that is stored, the baseline's update moves up to the snapshot's, since
 * every update up to there was found stored, and the ranges up to there are
 * dropped. Only while the baseline is still the one the decision was made on.
 * Its age stands, because the older sessions were not read again.
 */
function getKeptSnapshotBookkeeping(
  response: Response,
  userID: UserID,
  kept: KeptHistory,
  lastUpdateID: number,
): SessionsBookkeeping {
  // None of them is past the snapshot's update, or it would not be kept.
  const coveredRanges = Object.keys(storedUpdateRanges);
  return {
    before: [],
    data: () => keepOlderSessions(response.onyxData ?? [], userID, kept),
    after: () => {
      const vouched = getVouchedHistory(userID);
      if (!vouched || vouched.rebuild !== kept.vouched.rebuild) {
        return [];
      }
      return [
        ...(lastUpdateID > vouched.updateID
          ? [baselineUpdate(Onyx.METHOD.MERGE, {updateID: lastUpdateID})]
          : []),
        ...(coveredRanges.length > 0
          ? [
              {
                onyxMethod: Onyx.METHOD.MERGE,
                key: ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
                value: Object.fromEntries(
                  coveredRanges.map(last => [last, null]),
                ),
              } as OnyxUpdate,
            ]
          : []),
      ];
    },
  };
}

/**
 * A snapshot that replaces the whole map: the history starts over.
 *
 * Before the sessions are touched, the baseline is replaced by an empty one
 * that only names this rebuild, and the ranges are emptied: none from before
 * this snapshot matters now, and none left by another account may ever count.
 * Both are written as records, not removed, because only a write can be
 * waited for. The name is random, so no two rebuilds share one, whichever run
 * or browser tab they belong to.
 *
 * Once the snapshot is stored, the rebuild fills in the baseline it started:
 * whose history, as of which update, with which window, down to the
 * snapshot's floor (the same as its window to begin with). It leaves it
 * empty, so that the history is nobody's, when the snapshot has no update id
 * or is for more than one user (not a shape this knows). A later rebuild
 * takes the baseline over, and a mark set in the meantime stays on it.
 */
function getRebuildBookkeeping(
  request: Request,
  response: Response,
  context: ResponseContext,
  now: number,
): SessionsBookkeeping {
  const {replacedUserIDs, lastUpdateID} = context;
  const userID =
    replacedUserIDs.length === 1 ? replacedUserIDs.at(0) : undefined;
  const sessionsFrom = request.data?.sessionsFrom;
  const floor = typeof sessionsFrom === 'number' ? sessionsFrom : 0;
  const rebuild = NumberUtils.rand64();
  return {
    before: [
      baselineUpdate(Onyx.METHOD.SET, {rebuild}),
      {
        onyxMethod: Onyx.METHOD.SET,
        key: ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
        value: {},
      },
    ],
    data: () => [
      ...(response.onyxData ?? []),
      ...SessionWindow.getLoadedFromUpdates(request, response, replacedUserIDs),
    ],
    after: () =>
      userID && lastUpdateID !== undefined && baseline?.rebuild === rebuild
        ? [
            baselineUpdate(Onyx.METHOD.MERGE, {
              userID,
              at: now,
              updateID: lastUpdateID,
              windowFrom: floor,
              floor,
            }),
          ]
        : [],
  };
}

/**
 * The range an update records once its data is stored, to be asked for then.
 *
 * Nothing if a snapshot has come in since the update was met. The snapshot
 * may be older than the update and yet be applied over its data, and it has
 * taken stock of the ranges without this one. With no range the next launch
 * finds an update it holds no data of, and reads again.
 */
function getProvenRangeUpdates({
  previousUpdateID,
  lastUpdateID,
}: Pick<PushContext, 'previousUpdateID' | 'lastUpdateID'>): () => OnyxUpdate[] {
  const metAt = snapshotCount;
  return () =>
    snapshotCount === metAt
      ? getStoredUpdateRangeUpdates(previousUpdateID, lastUpdateID)
      : [];
}

/**
 * Anything that is not a snapshot: a write's answer, a replay of the log, or a
 * read.
 *
 * Before its data is applied, the baseline is marked as suspect when the data
 * may not match the server (see the header):
 *
 * - A read of the user's own sessions that an update overtook. The answer is
 *   merged when it lands, and nothing orders it after an update applied while
 *   it was in flight: it can carry a session as the server held it before
 *   that update, a deleted one included. Own reads carry a stamp
 *   (`updatesAppliedAtRead`); one for the baseline's user without a stamp
 *   counts as overtaken.
 * - Updates from the log (a replay, or an answer that carries its own) applied
 *   ahead of answers that still wait.
 * - A write the server refused, whose rollback puts back what the device held
 *   when the write was made. This is the refusal that comes back as an answer.
 *   One answered with a 4xx never gets here: the request queue rolls it back
 *   (`getRollbackMarkUpdates`).
 *
 * Once the data is stored, an answer that named the updates it carries
 * records their range (`getProvenRangeUpdates`). A replay of the log records
 * none, whatever it names (see the header). And a read that took the vouched
 * history further
 * down lowers the baseline's floor: it has to reach up to where the vouched
 * history ends, the map's own floor has to be down there by then, and the
 * baseline has to be the one it met.
 */
function getUpdateBookkeeping(
  request: Request,
  response: Response,
  context: ResponseContext,
  now: number,
): SessionsBookkeeping {
  const reach = SessionWindow.getReadReach(request, response);
  const stamp: unknown = request.data?.updatesAppliedAtRead;
  const isOwnRead =
    !!reach && (stamp !== undefined || reach.userID === baseline?.userID);
  const carriesLogUpdates =
    context.isLogReplay || context.previousUpdateID !== undefined;
  const isSuspect =
    (isOwnRead && stamp !== context.appliedUpdateCount) ||
    (context.isAheadOfQueue &&
      carriesLogUpdates &&
      touchesSessionOutOfReach(response.onyxData, now)) ||
    (response.jsonCode !== 200 &&
      touchesSessionOutOfReach(request.failureData, now));
  const rebuild = baseline?.rebuild;
  const getRanges = context.isLogReplay
    ? () => []
    : getProvenRangeUpdates(context);

  return {
    before: getSuspectUpdates(isSuspect),
    data: () => [
      ...(response.onyxData ?? []),
      ...SessionWindow.getLoadedFromUpdates(request, response, []),
    ],
    after: () => {
      const ranges = getRanges();
      const vouched = reach && getVouchedHistory(reach.userID);
      const loadedFrom = reach && SessionWindow.getLoadedFrom(reach.userID);
      if (
        !reach ||
        !vouched ||
        vouched.rebuild !== rebuild ||
        !(reach.from < vouched.floor) ||
        (reach.before !== undefined && reach.before < vouched.floor) ||
        loadedFrom === undefined ||
        loadedFrom > reach.from
      ) {
        return ranges;
      }
      return [
        ...ranges,
        baselineUpdate(Onyx.METHOD.MERGE, {floor: reach.from}),
      ];
    },
  };
}

/**
 * What applying a response takes: its onyxData as it should be applied, what
 * has to be withdrawn before that, and what may be claimed once it is stored
 * (see "The order things are stored in" in the header).
 */
function getResponseBookkeeping(
  request: Request,
  response: Response,
  context: ResponseContext,
  now: number = Date.now(),
): SessionsBookkeeping {
  const {replacedUserIDs, lastUpdateID} = context;
  if (replacedUserIDs.length === 0) {
    return getUpdateBookkeeping(request, response, context, now);
  }
  snapshotCount += 1;
  // A snapshot only ever replaces the caller's own map. More than one user in
  // it is not a shape this knows, so nothing is kept.
  if (replacedUserIDs.length === 1 && lastUpdateID !== undefined) {
    const userID = replacedUserIDs[0];
    const kept = planKeptHistory(request, response, userID, context, now);
    if (kept) {
      return getKeptSnapshotBookkeeping(response, userID, kept, lastUpdateID);
    }
  }
  return getRebuildBookkeeping(request, response, context, now);
}

/**
 * The same for a push, which is an update from the log with no request: the
 * mark when it is applied ahead of answers that still wait, and the range it
 * covers once its data is stored.
 */
function getPushBookkeeping(
  onyxData: OnyxUpdate[],
  context: PushContext,
  now: number = Date.now(),
): Pick<SessionsBookkeeping, 'before' | 'after'> {
  return {
    before: getSuspectUpdates(
      context.isAheadOfQueue && touchesSessionOutOfReach(onyxData, now),
    ),
    after: getProvenRangeUpdates(context),
  };
}

export {
  getAppliedUpdateCount,
  noteAppliedUpdate,
  touchesSessions,
  getConfirmedFloors,
  getStoredUpdateRangeUpdates,
  getResponseBookkeeping,
  getPushBookkeeping,
  getRollbackMarkUpdates,
};
export type {ResponseContext, PushContext, SessionsBookkeeping};
