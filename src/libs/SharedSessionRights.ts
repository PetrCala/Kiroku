import type {OnyxCollection} from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSessionId,
  DrinkingSessionList,
  SessionEntry,
  SessionMember,
  SharedSession,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {sumEntryCounts} from './SessionEntries';
import type {SessionEntryWithId} from './SessionEntries';
import {getSharedEntries} from './SharedSessionTimeline';
import {
  getActiveMembers,
  getSessionHostName,
  isSessionAdmin,
  isSharedSession,
} from './SharedSessionUtils';

/**
 * Who may do what in a shared session (Sessions v2 W6b, RFC §5.2 and §6).
 *
 * These mirror the server's rules so a control that would bounce isn't
 * offered. The server decides: a refusal rolls the change back and says why
 * (`SESSION_OP_REJECTIONS`).
 */

/** The live shared session a join or a first share would make the user leave. */
type SharedSessionToLeave = {
  /** Its id, to send as `leaveSessionId` */
  sessionId: DrinkingSessionId;

  /** Whose session it is. `undefined` while this device doesn't know. */
  hostName: string | undefined;
};

type MaybeShared = SharedSession | null | undefined;
type MaybeUserID = UserID | null | undefined;
type MaybeEntry = SessionEntry | null | undefined;

function getMember(
  shared: MaybeShared,
  uid: MaybeUserID,
): SessionMember | undefined {
  return uid ? shared?.members?.[uid] : undefined;
}

/**
 * Whether `uid` is in the session now. True until the server confirms that
 * they left, so a member on their way out still counts: see
 * `isPendingRemoval`.
 */
function isActiveSessionMember(shared: MaybeShared, uid: MaybeUserID): boolean {
  return (
    getMember(shared, uid)?.status === CONST.SHARED_SESSION.MEMBER_STATUS.ACTIVE
  );
}

/**
 * Whether `uid` is on their way out: they are leaving or being removed on
 * this device, and the server hasn't answered yet (RFC §5.4).
 */
function isPendingRemoval(shared: MaybeShared, uid: MaybeUserID): boolean {
  return getMember(shared, uid)?.pending_removal === true;
}

/** Whether `uid` may still change anything in the session. */
function mayWrite(shared: MaybeShared, uid: MaybeUserID): uid is UserID {
  return isActiveSessionMember(shared, uid) && !isPendingRemoval(shared, uid);
}

/**
 * Whether `uid` may edit a drink: it is theirs or they logged it, and it isn't
 * deleted. The host has no say over what someone else drank.
 */
function canEditSharedEntry(
  shared: MaybeShared,
  entry: MaybeEntry,
  uid: MaybeUserID,
): boolean {
  return (
    mayWrite(shared, uid) &&
    !!entry &&
    entry.deleted !== true &&
    (entry.author_uid === uid || entry.target_uid === uid)
  );
}

/** Whether `uid` may delete a drink: whoever may edit it, and the host. */
function canDeleteSharedEntry(
  shared: MaybeShared,
  entry: MaybeEntry,
  uid: MaybeUserID,
): boolean {
  return (
    canEditSharedEntry(shared, entry, uid) ||
    (mayWrite(shared, uid) &&
      !!entry &&
      entry.deleted !== true &&
      isSessionAdmin(shared, uid))
  );
}

/**
 * Whether `uid` may hand a drink back to the table: any drink that is theirs,
 * whoever logged it, also after the session has ended.
 */
function canDeclineSharedEntry(
  shared: MaybeShared,
  entry: MaybeEntry,
  uid: MaybeUserID,
): boolean {
  return (
    mayWrite(shared, uid) &&
    !!entry &&
    entry.deleted !== true &&
    entry.target_uid === uid
  );
}

/**
 * Whether `uid` may take a drink nobody has claimed yet. Claims don't expire:
 * a session that has ended still takes them.
 */
function canClaimSharedEntry(
  shared: MaybeShared,
  entry: MaybeEntry,
  uid: MaybeUserID,
): boolean {
  return (
    mayWrite(shared, uid) &&
    !!entry &&
    entry.deleted !== true &&
    entry.target_uid === CONST.SHARED_SESSION.UNCLAIMED_TARGET
  );
}

/** The drinks `uid` could claim, oldest first. */
function getClaimableEntries(
  shared: MaybeShared,
  uid: MaybeUserID,
): SessionEntryWithId[] {
  return getSharedEntries(shared).filter(entry =>
    canClaimSharedEntry(shared, entry, uid),
  );
}

/**
 * How many drinks `uid` could claim. An entry can stand for more than one, and
 * is claimed as a whole.
 */
function getClaimableCount(shared: MaybeShared, uid: MaybeUserID): number {
  return sumEntryCounts(getClaimableEntries(shared, uid));
}

/**
 * Who a round goes to: everyone in the session now, the user included, the
 * host first. Someone on their way out gets none.
 */
function getRoundTargets(shared: MaybeShared): UserID[] {
  return getActiveMembers(shared)
    .filter(({member}) => member.pending_removal !== true)
    .map(({userID}) => userID);
}

/**
 * Who the session can go to when `uid`, its host, leaves: the other people in
 * it, the longest-standing first. That one is who the server picks by itself.
 * Nobody, when the host is the last one there.
 */
function getHostSuccessors(shared: MaybeShared, uid: MaybeUserID): UserID[] {
  return getRoundTargets(shared).filter(userID => userID !== uid);
}

/**
 * The live shared session the user is in, which joining or sharing another one
 * makes them leave: one live shared session at a time.
 *
 * It is looked up among the user's stored sessions, not in the live buffer,
 * which may hold a solo session meanwhile. With more than one (two devices can
 * join at the same moment) it is the one that started last, like the server's.
 *
 * @param storedSessions The user's own sessions (`useCurrentUserDrinkingSessions`)
 * @param sharedSessions The shared documents this device holds
 * @param uid The signed-in user
 * @param exceptSessionId The session being joined, which is never the one to leave
 */
function getSharedSessionToLeave(
  storedSessions: DrinkingSessionList | null | undefined,
  sharedSessions: OnyxCollection<SharedSession>,
  uid: MaybeUserID,
  exceptSessionId?: DrinkingSessionId,
): SharedSessionToLeave | undefined {
  if (!storedSessions || !uid) {
    return undefined;
  }
  const [current] = Object.entries(storedSessions)
    .filter(([sessionId, session]) => {
      if (
        sessionId === exceptSessionId ||
        !session?.ongoing ||
        !isSharedSession(session) ||
        session.member_status
      ) {
        return false;
      }
      const shared =
        sharedSessions?.[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`];
      // The document knows better than the copy whether the user is still in
      // and the session still runs. Without one, or without its members, the
      // copy is what there is.
      return (
        !shared?.members ||
        (shared.ongoing !== false && isActiveSessionMember(shared, uid))
      );
    })
    .sort(([, a], [, b]) => b.start_time - a.start_time);
  if (!current) {
    return undefined;
  }
  const [sessionId] = current;
  return {
    sessionId,
    hostName: getSessionHostName(
      sharedSessions?.[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`],
    ),
  };
}

export {
  canClaimSharedEntry,
  canDeclineSharedEntry,
  canDeleteSharedEntry,
  canEditSharedEntry,
  getClaimableCount,
  getClaimableEntries,
  getHostSuccessors,
  getRoundTargets,
  getSharedSessionToLeave,
  isActiveSessionMember,
  isPendingRemoval,
};
export type {SharedSessionToLeave};
