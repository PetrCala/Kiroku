import Onyx from 'react-native-onyx';
import type {OnyxCollection} from 'react-native-onyx';
import type {OwnSessionChoice} from '@libs/API/parameters';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import Log from '@libs/Log';
import Navigation from '@libs/Navigation/Navigation';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {getClaimableEntries} from '@libs/SharedSessionRights';
import * as DrinkingSession from '@userActions/DrinkingSession';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as Nearby from '@userActions/Nearby';
import {
  fetchSessionJoinCode,
  getSharedSessionErrorKind,
  inviteFriendsToSession,
  joinSharedSession,
  respondToSessionInvite,
} from '@userActions/SharedSession';
import type {SharedSessionErrorKind} from '@userActions/SharedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSession as DrinkingSessionType,
  DrinkingSessionId,
  SessionInviteOutcome,
  SharedSession,
  UserDataList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

// The shared sessions this device holds whole, to know whether a session just
// joined has drinks waiting to be claimed.
let sharedSessions: OnyxCollection<SharedSession> | undefined;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring; the join flow reads this once it is done, with no React context to hang a useOnyx on
Onyx.connect({
  key: ONYXKEYS.COLLECTION.SHARED_SESSION,
  waitForCollectionCallback: true,
  callback: value => {
    sharedSessions = value ?? undefined;
  },
});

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
  | SharedSessionErrorKind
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

/** The joined session, and whether it is open in the live buffer now. */
type JoinResult = {sessionId: DrinkingSessionId; isOpen: boolean};

/**
 * Thrown before anything is sent when the session the joiner is in can't be
 * moved or left yet: some of its drinks have not reached the server, and
 * joining now would leave them behind.
 */
class OwnSessionStillSavingError extends Error {
  constructor() {
    super('The own live session still has unsent writes');
    this.name = 'OwnSessionStillSavingError';
  }
}

/**
 * How long to wait for the joiner's own slice of the session to land in the
 * cache. It comes with the join's answer, or right after it when the client
 * first has to catch up on updates it missed.
 */
const OWN_SLICE_TIMEOUT_MS = 15 * 1000;

/** How long the joiner's own session gets to send what it has queued. */
const OWN_WRITES_TIMEOUT_MS = 10 * 1000;

/**
 * Let this device's writes to the joiner's own live session reach the server
 * before the join: a save still on its debounce goes out now, the request
 * queue is started, and it gets up to `timeoutMs` to deliver what it holds for
 * the session. Resolves with whether nothing for the session is left unsent.
 * Offline, the queue can't drain, so this resolves `false` once the time is
 * up.
 */
async function settleOwnSessionWrites(
  sessionId: DrinkingSessionId,
  timeoutMs = OWN_WRITES_TIMEOUT_MS,
): Promise<boolean> {
  if (!DrinkingSession.sendPendingLiveSessionSave(sessionId)) {
    return true;
  }
  SequentialQueue.flush();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    SequentialQueue.waitForIdle(),
    new Promise<void>(resolve => {
      timer = setTimeout(resolve, timeoutMs);
    }),
  ]);
  clearTimeout(timer);
  return !DrinkingSession.hasPendingSessionWrite(sessionId);
}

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

/**
 * The newest server update this client has applied, read once Onyx has it
 * loaded. After a join resolves, that is the join's own answer or later.
 */
function readLastAppliedUpdateID(): Promise<number | undefined> {
  return new Promise(resolve => {
    let isDone = false;
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
      callback: value => {
        if (isDone) {
          return;
        }
        isDone = true;
        Onyx.disconnect(connection);
        resolve(typeof value === 'number' && value > 0 ? value : undefined);
      },
    });
  });
}

/**
 * The signed-in user's own slice of `sessionId`
 * (`cachedDrinkingSessions[uid][sessionId]`, `shared: true`), as soon as it
 * is in the cache, or `undefined` if it doesn't arrive within `timeoutMs`.
 *
 * Someone who comes back still has the ended copy of their earlier stay, marked
 * as left. That one isn't it.
 */
function waitForOwnSlice(
  userID: string,
  sessionId: DrinkingSessionId,
  timeoutMs = OWN_SLICE_TIMEOUT_MS,
): Promise<DrinkingSessionType | undefined> {
  return new Promise(resolve => {
    let isDone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      callback: value => {
        const slice = value?.[userID]?.[sessionId];
        if (isDone || !slice || slice.member_status) {
          return;
        }
        isDone = true;
        clearTimeout(timer);
        Onyx.disconnect(connection);
        resolve(slice);
      },
    });
    timer = setTimeout(() => {
      if (isDone) {
        return;
      }
      isDone = true;
      Onyx.disconnect(connection);
      resolve(undefined);
    }, timeoutMs);
  });
}

/** The user's own session `sessionId`, once it's here (`waitForOwnSlice`). */
function waitForOwnSession(
  sessionId: DrinkingSessionId,
): Promise<DrinkingSessionType | undefined> {
  const userID = getFirebaseAuth().currentUser?.uid;
  return userID
    ? waitForOwnSlice(userID, sessionId)
    : Promise.resolve(undefined);
}

/**
 * Put a shared session the user is a member of into the live buffer, or one of
 * their own that a join has just started for them. Resolves
 * with whether it did: `false` when the user's slice never arrived or the
 * session is no longer live.
 */
async function openJoinedSession(
  sessionId: DrinkingSessionId,
): Promise<boolean> {
  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID) {
    return false;
  }
  const slice = await waitForOwnSlice(userID, sessionId);
  if (!slice?.ongoing) {
    Log.info('[SharedSessionJoin] Joined session is not live here', false, {
      sessionId,
      hasSlice: !!slice,
    });
    return false;
  }
  const acknowledgedUpdateID = await readLastAppliedUpdateID();
  if (acknowledgedUpdateID === undefined) {
    // Without the stamp, a snapshot taken before the join can still clear
    // the buffer once; the next one puts the session back.
    Log.info('[SharedSessionJoin] Opened without a write ack', false, {
      sessionId,
    });
  }
  await DrinkingSession.adoptLiveSession(
    slice,
    sessionId,
    acknowledgedUpdateID,
  );
  return true;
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
  return getSharedSessionErrorKind(error);
}

/**
 * Leave the join flow for the session: Home underneath, the live screen on
 * top, so Back from the session goes Home and not to a Join screen that
 * would only open it again. A session that is not live here (it ended right
 * then) is found on Home.
 *
 * When there are drinks nobody has claimed yet, the claim screen opens over the
 * live screen: some of them may be the joiner's (RFC §7.4).
 */
function navigateToJoinedSession(
  sessionId: DrinkingSessionId,
  isOpen: boolean,
): void {
  Navigation.resetToHome();
  if (!isOpen) {
    return;
  }
  Navigation.navigate(ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId));
  const claimable = getClaimableEntries(
    sharedSessions?.[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`],
    getFirebaseAuth().currentUser?.uid,
  );
  if (claimable.length > 0) {
    // A frame later, once the live screen is up: of two screens asked for at
    // once only the later one opens, and Back would skip the session.
    requestAnimationFrame(() =>
      Navigation.navigate(ROUTES.DRINKING_SESSION_CLAIM.getRoute(sessionId)),
    );
  }
}

export {
  settleOwnSessionWrites,
  settleSessionToLeave,
  getJoinErrorKind,
  joinAndOpenSharedSession,
  navigateToJoinedSession,
  openJoinedSession,
  OwnSessionStillSavingError,
  shareSession,
  shareWithFriends,
  waitForOwnSession,
};
export type {JoinErrorKind, JoinRequest, JoinResult, JoinTarget};
