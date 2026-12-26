import Onyx from 'react-native-onyx';
import type {OnyxCollection} from 'react-native-onyx';
import type {
  AddRoundOpPayload,
  RemoveRoundOpPayload,
} from '@libs/API/parameters';
import DateUtils from '@libs/DateUtils';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import generatePushID from '@libs/generatePushID';
import {
  getJoinedRoundTargets,
  isJoinedSessionsEnabled,
  isOwnPouredRound,
} from '@libs/JoinedSessionUtils';
import * as LiveSessionCache from '@libs/LiveSessionCache';
import Log from '@libs/Log';
import {buildEntryPatchOps} from '@libs/SessionOpBuilders';
import type {PendingSessionOp} from '@libs/SessionOpBuilders';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkKey,
  JoinedSession,
  JoinedSessionId,
  SessionEntry,
  SessionEntryId,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import * as DS from './DrinkingSession';
import {buildEntry} from './SharedSessionOps';

/**
 * Rounds in a joined session: one tap logs the same drink for everybody whose
 * session is still going on, each in a session of their own.
 *
 * This device only ever holds the user's own drink. It stands for the round:
 * `round_targets` on it says whom else it was logged for. The server puts the
 * drinks into the other sessions and answers with those that got there, so a
 * round needs no connection to be logged. The user's own drink stays whatever
 * became of the link by the time the round goes out.
 */

/** What a round is of: the drink, and how many of it each person had. */
type JoinedRound = {
  /** The drink type */
  drinkKey: DrinkKey;

  /** How many each person had. One by default. */
  amount?: number;
} & AddEntryOverrides;

/** A round just logged: what the caller needs to say so and to offer an undo. */
type LoggedJoinedRound = {
  /** The user's own drink of it, which `removeRound` takes */
  entryId: SessionEntryId;

  /**
   * The round's id, which its drinks carry as `round_id`. `undefined` when
   * nobody else was there any more, and it was logged as an ordinary drink.
   */
  roundId?: string;

  /** When it happened (ms) */
  ts: number;

  /** Everybody else it was logged for */
  targetIDs: UserID[];
};

// Who is in the links this device holds, to know whom a round is for.
let joinedSessions: OnyxCollection<JoinedSession> | undefined;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring; a round is logged synchronously on the tap, with no React context to hang a useOnyx on
Onyx.connect({
  key: ONYXKEYS.COLLECTION.JOINED_SESSION,
  waitForCollectionCallback: true,
  callback: value => {
    joinedSessions = value ?? undefined;
  },
});

/** The live session, if it's this one and it's linked to others, and the link. */
function getLiveJoinedSession(
  sessionId: DrinkingSessionId,
): {live: DrinkingSession; joinedID: JoinedSessionId} | undefined {
  const live = LiveSessionCache.get();
  if (live?.id !== sessionId || !live.ongoing) {
    return undefined;
  }
  // The stored copy hears of a link first. The buffer waits for the user's own
  // writes to settle.
  const joinedID = (DS.getStoredSession(sessionId) ?? live).joined_id;
  return joinedID ? {live, joinedID} : undefined;
}

/**
 * Log a drink for everybody in the joined session at once, the user included.
 * `undefined` when nothing was logged: the session isn't live or linked, or the
 * user's own part would take them over the limit. What the others have room for
 * isn't known here, and isn't asked.
 */
function addRound(
  sessionId: DrinkingSessionId,
  {drinkKey, amount = 1, ...overrides}: JoinedRound,
): LoggedJoinedRound | undefined {
  const userID = getFirebaseAuth().currentUser?.uid;
  const session = isJoinedSessionsEnabled()
    ? getLiveJoinedSession(sessionId)
    : undefined;
  if (
    !userID ||
    !session ||
    !DS.hasRoomForDrink(session.live, drinkKey, amount)
  ) {
    Log.info('[JoinedRounds] Not logging a round', false, {
      sessionId,
      isLinked: !!session,
    });
    return undefined;
  }
  const targetIDs = getJoinedRoundTargets(
    joinedSessions?.[
      `${ONYXKEYS.COLLECTION.JOINED_SESSION}${session.joinedID}`
    ],
    userID,
  ).filter(target => target !== userID);
  const drink = buildEntry(
    {drinkKey, amount, ...overrides},
    userID,
    userID,
    DateUtils.getServerTime(),
  );
  const entryId = generatePushID();

  if (targetIDs.length === 0) {
    const [op] = buildEntryPatchOps(undefined, {[entryId]: drink});
    sendLiveOp(sessionId, op);
    return {entryId, ts: drink.ts, targetIDs};
  }

  const roundId = generatePushID();
  const roundTargets: Record<SessionEntryId, UserID> = Object.fromEntries(
    targetIDs.map(target => [generatePushID(), target]),
  );
  const entry: SessionEntry = {
    ...drink,
    round_id: roundId,
    round_targets: roundTargets,
  };
  const {ts, key, count, source, volume_ml: volumeMl, abv} = drink;
  const payload: AddRoundOpPayload = {
    joined_id: session.joinedID,
    round_id: roundId,
    ts,
    key,
    count,
    source,
    ...(volumeMl !== undefined && {volume_ml: volumeMl}),
    ...(abv !== undefined && {abv}),
    entries: {[entryId]: userID, ...roundTargets},
  };
  sendLiveOp(sessionId, {
    type: CONST.SESSION_OP.TYPE.ADD_ROUND,
    payload,
    patch: {entries: {[entryId]: entry}},
    undo: {entries: {[entryId]: null}},
  });
  return {entryId, roundId, ts, targetIDs};
}

/** Send an op of the live session, which shows its change at once. */
function sendLiveOp(sessionId: DrinkingSessionId, op: PendingSessionOp): void {
  // The next tap builds on the cache, which is read before Onyx has passed the
  // change around.
  LiveSessionCache.patch(sessionId, op.patch);
  DS.sendSessionOps([op], sessionId, DS.liveBufferApplier());
}

/**
 * Take a round back from everybody it reached, by the user's own drink of it:
 * the undo of `addRound`, and the same from the drink's row later on. Works as
 * long as the session is there: after it has ended, after the user has left the
 * link, and when their own drink is gone already. A drink its owner has edited
 * since stays with them, which is the server's to know.
 *
 * It waits its turn behind a round that hasn't been sent yet, instead of
 * cancelling it: a round in the queue may have reached the server already, with
 * only the answer lost.
 *
 * @returns Whether there was anything to take back
 */
function removeRound(
  sessionId: DrinkingSessionId,
  entryId: SessionEntryId,
): boolean {
  const found = findDrink(sessionId, entryId);
  if (!found || found.entry.poured_by || !found.entry.round_id) {
    Log.info('[JoinedRounds] No round to take back', false, {
      sessionId,
      entryId,
    });
    return false;
  }
  const removal = getRemovalOp(found.session, entryId);
  // Nobody else got it: what's left is a drink of the user's own.
  if (!isOwnPouredRound(found.entry)) {
    return !!removal && sendRemoval(sessionId, found, removal);
  }
  const payload: RemoveRoundOpPayload = {entryId};
  return sendRemoval(sessionId, found, {
    type: CONST.SESSION_OP.TYPE.REMOVE_ROUND,
    payload,
    patch: removal?.patch ?? {},
    undo: removal?.undo ?? {},
  });
}

/**
 * Remove one drink of a round from the user's own session and leave everybody
 * else theirs: "Not mine" on a drink somebody else logged, or the user's own
 * part of a round of theirs.
 *
 * `DrinkingSession.removeSessionEntry` does it for a session that is open. This
 * one is for a removal that waited for an undo, by when it may have ended.
 *
 * @returns Whether there was anything to remove
 */
function removeOwnRoundDrink(
  sessionId: DrinkingSessionId,
  entryId: SessionEntryId,
): boolean {
  const found = findDrink(sessionId, entryId);
  const removal = found && getRemovalOp(found.session, entryId);
  return !!removal && sendRemoval(sessionId, found, removal);
}

/**
 * Whether this device has the drink, so that the two removals above can do
 * something. Right after a launch it may not yet: a drink that hasn't been sent
 * is only in the live session, which can be read from storage after the others.
 */
function hasRoundDrink(
  sessionId: DrinkingSessionId,
  entryId: SessionEntryId,
): boolean {
  return !!findDrink(sessionId, entryId);
}

/** A drink of the user's own session, and where the session is. */
type FoundDrink = {
  userID: UserID;
  session: DrinkingSession;
  entry: SessionEntry;
  isLive: boolean;
};

function findDrink(
  sessionId: DrinkingSessionId,
  entryId: SessionEntryId,
): FoundDrink | undefined {
  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID || !isJoinedSessionsEnabled()) {
    return undefined;
  }
  const live = LiveSessionCache.get();
  const isLive = live?.id === sessionId;
  // Until the live session is read from storage, the stored copy stands in.
  const session = isLive ? live : DS.getStoredSession(sessionId);
  const entry = session?.entries?.[entryId];
  return session && entry ? {userID, session, entry, isLive} : undefined;
}

/** The op that removes one drink, or nothing when it's removed already. */
function getRemovalOp(
  session: DrinkingSession,
  entryId: SessionEntryId,
): PendingSessionOp | undefined {
  const [removal] = buildEntryPatchOps(
    session.entries,
    DSUtils.removeSessionEntryById(session, entryId, DateUtils.getServerTime()),
  );
  return removal;
}

/** Send what removes a drink, wherever its session is by now. */
function sendRemoval(
  sessionId: DrinkingSessionId,
  {userID, session, isLive}: FoundDrink,
  op: PendingSessionOp,
): boolean {
  if (isLive) {
    sendLiveOp(sessionId, op);
    return true;
  }
  removeFromEditBuffer(sessionId, op);
  DS.sendSessionOps(
    [op],
    sessionId,
    DS.cachedSessionApplier(userID, sessionId),
    {
      error: ERRORS.SESSION.CHANGE_FAILED,
      undoBase: {start_time: session.start_time},
    },
  );
  return true;
}

/**
 * Take the drink out of the edit screen as well, if it has the session open.
 * Its save would put it back otherwise.
 */
function removeFromEditBuffer(
  sessionId: DrinkingSessionId,
  {patch}: PendingSessionOp,
): void {
  const edited = DSUtils.getDrinkingSessionData(sessionId);
  if (
    !edited ||
    DSUtils.getDrinkingSessionOnyxKey(sessionId) !== ONYXKEYS.EDIT_SESSION_DATA
  ) {
    return;
  }
  const entries = Object.fromEntries(
    Object.entries(patch.entries ?? {}).flatMap(([entryId, change]) => {
      const entry = edited.entries?.[entryId];
      return entry ? [[entryId, {...entry, ...change}]] : [];
    }),
  );
  DSUtils.setLocalSessionCache(ONYXKEYS.EDIT_SESSION_DATA, {
    ...edited,
    entries: {...edited.entries, ...entries},
  });
  Onyx.merge(ONYXKEYS.EDIT_SESSION_DATA, {entries});
}

export {addRound, hasRoundDrink, removeOwnRoundDrink, removeRound};
export type {JoinedRound, LoggedJoinedRound};
