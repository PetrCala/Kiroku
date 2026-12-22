import Onyx from 'react-native-onyx';
import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import Log from '@libs/Log';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSessionId,
  DrinkKey,
  SessionEntryId,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionOpId} from '@src/types/onyx/SessionOpRejection';

/** A drink to log for other people at the table: what, how many, which serving. */
type SharedDrink = {
  /** The drink type */
  drinkKey: DrinkKey;

  /** How many each person had. One by default. */
  amount?: number;
} & AddEntryOverrides;

/** A round: the same drink for everyone in the session. */
type SharedRound = SharedDrink & {
  /**
   * How many more of it to put on the table for people who haven't joined yet.
   * They go out in the same round, unclaimed. None by default.
   */
  unclaimedCount?: number;
};

/** A round just logged: what the caller needs to offer an undo. */
type LoggedRound = {
  /** The round's id, which its drinks carry as `round_id` */
  roundId: string;

  /** Every drink of the round */
  entryIds: SessionEntryId[];

  /** When it happened (ms) */
  ts: number;
};

/** A drink just logged, like `DrinkingSession.addSessionEntry` returns it. */
type LoggedDrink = {entryId: SessionEntryId; ts: number};

/**
 * Log one drink for everyone in the session at once, the user included.
 * `undefined` when nothing was logged.
 */
function addRound(
  sessionId: DrinkingSessionId,
  round: SharedRound,
): LoggedRound | undefined {
  Log.info('[SharedSessionOps] addRound', false, {sessionId, ...round});
  return undefined;
}

/**
 * Log one drink for nobody in particular, for someone to claim. `undefined`
 * when nothing was logged.
 */
function addUnclaimedDrink(
  sessionId: DrinkingSessionId,
  drink: SharedDrink,
): LoggedDrink | undefined {
  Log.info('[SharedSessionOps] addUnclaimedDrink', false, {
    sessionId,
    ...drink,
  });
  return undefined;
}

/** Hand one of the user's drinks back to the table. */
function declineEntry(
  sessionId: DrinkingSessionId,
  entryId: SessionEntryId,
): void {
  Log.info('[SharedSessionOps] declineEntry', false, {sessionId, entryId});
}

/** Take drinks nobody has claimed yet. Each stands or falls on its own. */
function claimEntries(
  sessionId: DrinkingSessionId,
  entryIds: SessionEntryId[],
): void {
  Log.info('[SharedSessionOps] claimEntries', false, {sessionId, entryIds});
}

/** Leave the session. The user's drinks stay in it. */
function leaveSharedSession(sessionId: DrinkingSessionId): void {
  Log.info('[SharedSessionOps] leaveSharedSession', false, {sessionId});
}

/** Take someone out of the session, or take back their invite. Admin only. */
function removeSessionMember(sessionId: DrinkingSessionId, uid: UserID): void {
  Log.info('[SharedSessionOps] removeSessionMember', false, {sessionId, uid});
}

/** Make another member the host. Admin only. */
function transferSessionAdmin(sessionId: DrinkingSessionId, uid: UserID): void {
  Log.info('[SharedSessionOps] transferSessionAdmin', false, {sessionId, uid});
}

/** Let everyone in the session invite people, or only the host. Admin only. */
function setMembersCanInvite(
  sessionId: DrinkingSessionId,
  value: boolean,
): void {
  Log.info('[SharedSessionOps] setMembersCanInvite', false, {sessionId, value});
}

/**
 * Delete the user's copy of the session for good, with their drinks in it.
 * They leave first if it is still running. Drinks they logged for others stay.
 */
function deleteSharedSessionCopy(sessionId: DrinkingSessionId): void {
  Log.info('[SharedSessionOps] deleteSharedSessionCopy', false, {sessionId});
}

/** The user has seen why an op was refused. */
function dismissSessionOpRejection(opId: SessionOpId): void {
  Onyx.merge(ONYXKEYS.SESSION_OP_REJECTIONS, {[opId]: null});
}

export {
  addRound,
  addUnclaimedDrink,
  claimEntries,
  declineEntry,
  deleteSharedSessionCopy,
  dismissSessionOpRejection,
  leaveSharedSession,
  removeSessionMember,
  setMembersCanInvite,
  transferSessionAdmin,
};
export type {LoggedDrink, LoggedRound, SharedDrink, SharedRound};
