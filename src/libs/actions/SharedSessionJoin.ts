import Onyx from 'react-native-onyx';
import type {OwnSessionChoice} from '@libs/API/parameters';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import {getSessionErrorKind} from '@libs/SessionErrorKind';
import type {SessionErrorKind} from '@libs/SessionErrorKind';
import * as DrinkingSession from '@userActions/DrinkingSession';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as Nearby from '@userActions/Nearby';
import {
  fetchSessionJoinCode,
  inviteFriendsToSession,
  joinSharedSession,
  respondToSessionInvite,
} from '@userActions/SharedSession';
import {
  openJoinedSession,
  OwnSessionStillSavingError,
  settleOwnSessionWrites,
} from '@userActions/SessionJoin';
import type {JoinResult} from '@userActions/SessionJoin';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSessionId,
  SessionInviteOutcome,
  UserDataList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

let userDataList: UserDataList | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.USER_DATA_LIST,
  callback: value => {
    userDataList = value ?? undefined;
  },
});

/**
 * Joining a shared session from the Join and invite screens (Sessions v2
 * W6a, RFC §7.3 and §7.5), on top of the plain calls in `SharedSession`: the
 * joiner's own live session is let settle first, and the joined session is
 * then opened in the live buffer, which the sync rule would never do by
 * itself (contract default 2). Sharing a session of one's own is here as well,
 * since it takes the user out of another shared session just like a join.
 */

/** How the screens learn a join failed: the server's answer, or ours. */
type JoinErrorKind =
  | SessionErrorKind
  /** The own session's drinks are still on their way to the server. */
  | 'still_saving';

/** What a join carries beyond the code or the invite. */
type JoinRequest = {
  /** The joiner saw that joining makes them friends with the host. */
  confirmFriendship?: boolean;

  /** What happens to the joiner's own live session, if they have one. */
  ownSession?: OwnSessionChoice;

  /** The live shared session the joiner agreed to leave for this one. */
  leaveSessionId?: DrinkingSessionId;
};

/** The way in: a join code, or a pending invite to a session. */
type JoinTarget = {code: string} | {inviteSessionId: DrinkingSessionId};

/**
 * Get everything this device has for the shared session `sessionId` to the
 * server before a join or a share takes the user out of it. The server takes no
 * drinks from someone who has left, so with some still on their way nothing may
 * be sent: this throws `OwnSessionStillSavingError` then.
 *
 * Unlike the other ways out (`SessionLeave.leaveSession`), the leave is part of
 * another request here. Whatever is held back for the session has to be queued
 * on the first line.
 */
async function settleSessionToLeave(
  sessionId: DrinkingSessionId,
): Promise<void> {
  DrinkRemoval.sendHeldDrinkRemoval();
  if (!(await settleOwnSessionWrites(sessionId))) {
    throw new OwnSessionStillSavingError();
  }
}

/** Send the join. It rejects like the plain calls. */
async function sendJoin(
  target: JoinTarget,
  request: JoinRequest,
): Promise<DrinkingSessionId> {
  // Read ahead: the answer takes the invite away.
  const uid = getFirebaseAuth().currentUser?.uid;
  const invites = uid ? userDataList?.[uid]?.session_invites : undefined;
  if ('inviteSessionId' in target) {
    return Nearby.answerInviteFrom(
      invites?.[target.inviteSessionId]?.invited_by,
      () =>
        respondToSessionInvite(target.inviteSessionId, {
          ...request,
          accept: true,
        }),
    );
  }
  const sessionId = await joinSharedSession(target.code, request);
  // A code may lead where an invite was waiting, which it answers as well.
  const inviterID = invites?.[sessionId]?.invited_by;
  if (inviterID) {
    Nearby.finishNearbyMatch(inviterID);
  }
  return sessionId;
}

/**
 * Join a shared session, by its code or by accepting an invite to it, and
 * open it in the live buffer. Resolves with the session's id and whether it
 * is now in the buffer. Rejects like the plain calls (map the error with
 * `getJoinErrorKind`): on a 428 nothing was written, so show the friendship
 * confirmation and call again with `confirmFriendship`.
 *
 * The session they leave for this one (`leaveSessionId`) gets its writes out
 * first, and so does their own live session. Moving it takes
 * the drinks the server holds, so the move is refused here, before anything
 * is sent, while some are still on their way.
 *
 * A moved session is gone on the server, and the join's answer removes it
 * from the cache (kiroku-api `admitMember`). Opening the joined session
 * replaces it in the live buffer; when that can't happen here, it is taken
 * out of the buffer instead, so no drink is logged into a deleted session.
 */
async function joinAndOpenSharedSession(
  target: JoinTarget,
  request: JoinRequest = {},
): Promise<JoinResult> {
  const {ownSession, leaveSessionId} = request;
  if (leaveSessionId) {
    await settleSessionToLeave(leaveSessionId);
  }
  if (ownSession) {
    const isSettled = await settleOwnSessionWrites(ownSession.sessionId);
    if (
      !isSettled &&
      ownSession.mode === CONST.SHARED_SESSION.OWN_SESSION_MODE.MOVE
    ) {
      throw new OwnSessionStillSavingError();
    }
  }
  const sessionId = await sendJoin(target, request);
  const isOpen = await openJoinedSession(sessionId);
  if (
    !isOpen &&
    ownSession?.mode === CONST.SHARED_SESSION.OWN_SESSION_MODE.MOVE
  ) {
    DrinkingSession.clearLiveBufferOf(ownSession.sessionId);
  }
  return {sessionId, isOpen};
}

/**
 * Fetch a session's join code, which shares one that is still solo. Sharing it
 * takes the user out of the live shared session they are in, so that one's
 * drinks go to the server first. Resolves with the code, and rejects like a
 * join (`getJoinErrorKind`).
 */
async function shareSession(
  sessionId: DrinkingSessionId,
  leaveSessionId?: DrinkingSessionId,
): Promise<string> {
  if (!leaveSessionId) {
    return fetchSessionJoinCode(sessionId);
  }
  await settleSessionToLeave(leaveSessionId);
  return fetchSessionJoinCode(sessionId, {leaveSessionId});
}

/** Invite friends to a session, which shares it as `shareSession` does. */
async function shareWithFriends(
  sessionId: DrinkingSessionId,
  userIds: UserID[],
  leaveSessionId?: DrinkingSessionId,
): Promise<Record<UserID, SessionInviteOutcome>> {
  if (!leaveSessionId) {
    return inviteFriendsToSession(sessionId, userIds);
  }
  await settleSessionToLeave(leaveSessionId);
  return inviteFriendsToSession(sessionId, userIds, {leaveSessionId});
}

/** Map a failed join or share to what the screen shows. */
function getJoinErrorKind(error: unknown): JoinErrorKind {
  if (error instanceof OwnSessionStillSavingError) {
    return 'still_saving';
  }
  return getSessionErrorKind(error);
}

export {
  settleSessionToLeave,
  getJoinErrorKind,
  joinAndOpenSharedSession,
  shareSession,
  shareWithFriends,
};
export type {JoinErrorKind, JoinRequest, JoinTarget};
