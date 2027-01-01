import type {User} from 'firebase/auth';
import showAlert from '@components/Alert';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import * as Localize from '@libs/Localize';
import Log from '@libs/Log';
import Navigation from '@libs/Navigation/Navigation';
import * as NetworkStore from '@libs/Network/NetworkStore';
import * as DrinkingSession from '@userActions/DrinkingSession';
import {getGroupErrorKind, withGroupCheck} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import {inviteFriendsToSession} from '@userActions/SharedSession';
import {
  navigateToJoinedSession,
  openJoinedSession,
  OwnSessionStillSavingError,
  settleOwnSessionWrites,
  settleSessionToLeave,
} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSessionId,
  GroupID,
  SessionInviteOutcome,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

/**
 * A group's sessions (docs/groups.md, 4.8): starting one with the group,
 * bringing the group into one that's on, and joining from the group's page.
 * Needs shared sessions besides groups (`isGroupSessionsEnabled`).
 */

/** How bringing a group into a session failed. */
type GroupSessionErrorKind =
  | GroupErrorKind
  /** The session's drinks are still on their way to the server. */
  | 'still_saving';

/** A session, the group it's for, and who gets an invite with a push. */
type GroupSessionRequest = {
  /** The group */
  groupID: GroupID;

  /** The user's own live session */
  sessionId: DrinkingSessionId;

  /** The friends who were ticked. Without any, nobody is notified */
  friendIDs: UserID[];

  /** The live shared session the user agreed to leave for it */
  leaveSessionId?: DrinkingSessionId;
};

/** What came of it once the session is on the group's page. */
type GroupSessionResult = {
  /** What happened to each friend's invite */
  outcomes: Record<UserID, SessionInviteOutcome>;

  /** Why the invites didn't go out, if they didn't */
  inviteError?: GroupSessionErrorKind;
};

/** Map a failure to bring a group into a session to what the screen shows. */
function getGroupSessionErrorKind(error: unknown): GroupSessionErrorKind {
  if (error instanceof OwnSessionStillSavingError) {
    return 'still_saving';
  }
  return getGroupErrorKind(error);
}

/**
 * Show the user's own live session on the group's page, which shares it if it
 * wasn't shared yet, and invite the friends who were ticked.
 *
 * The session has to be on the server first, so what this device still holds of
 * it goes out before anything else. Rejects when the session didn't get on the
 * page (`getGroupSessionErrorKind`). Invites that fail after that don't undo it:
 * the result says so.
 */
async function bringGroupIntoSession({
  groupID,
  sessionId,
  friendIDs,
  leaveSessionId,
}: GroupSessionRequest): Promise<GroupSessionResult> {
  if (leaveSessionId) {
    await settleSessionToLeave(leaveSessionId);
  }
  if (!(await settleOwnSessionWrites(sessionId))) {
    throw new OwnSessionStillSavingError();
  }
  await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.ADD_GROUP_SESSION,
      {
        groupID,
        session_id: sessionId,
        ...(leaveSessionId ? {leave_session_id: leaveSessionId} : {}),
      },
    ),
  );
  if (friendIDs.length === 0) {
    return {outcomes: {}};
  }
  try {
    return {outcomes: await inviteFriendsToSession(sessionId, friendIDs)};
  } catch (error) {
    return {outcomes: {}, inviteError: getGroupSessionErrorKind(error)};
  }
}

/**
 * The second half of starting a session with a group, behind the live screen.
 * The user is in their session already, so all that's left to do on a failure is
 * to say so.
 */
async function bringGroupIntoNewSession(
  request: GroupSessionRequest,
): Promise<void> {
  let errorKind: GroupSessionErrorKind | undefined;
  try {
    errorKind = NetworkStore.isOffline()
      ? 'offline'
      : (await bringGroupIntoSession(request)).inviteError;
  } catch (error) {
    errorKind = getGroupSessionErrorKind(error);
  }
  if (!errorKind) {
    return;
  }
  Log.info('[GroupSession] Started without the group', false, {
    kind: errorKind,
  });
  showAlert(
    Localize.translateLocal('groups.start.notReachedTitle'),
    Localize.translateLocal('groups.start.notReached'),
  );
}

/**
 * Start a live session with a group: the session first, exactly as from Home,
 * and the group only after that. Resolves once the session is on screen. That
 * never waits for the rest, and it works without a connection; if the rest
 * fails, a message over the session says that the others can be invited from
 * there. Rejects only when the session itself couldn't start.
 *
 * Like the other two below, it goes to the session only while the screen that
 * asked is still in front (`useIsStillInFront`). Otherwise it's on Home.
 */
async function startSessionWithGroup(
  request: Omit<GroupSessionRequest, 'sessionId'>,
  user: User | null,
  timezone: SelectedTimezone | undefined,
  isStillInFront: () => boolean,
): Promise<void> {
  const sessionId = await DrinkingSession.startLiveDrinkingSession(
    user,
    timezone,
    CONST.SESSION.OPENED_FROM.GROUP,
  );
  if (isStillInFront()) {
    navigateToJoinedSession(sessionId, true);
  }
  bringGroupIntoNewSession({...request, sessionId});
}

/**
 * Join a session on a group's page. It goes through the screen every join goes
 * through, which asks first when joining makes two people friends. The code is
 * read only now, so it isn't lying around in the group's data.
 */
async function joinGroupSession(
  groupID: GroupID,
  sessionId: DrinkingSessionId,
  isStillInFront: () => boolean,
): Promise<void> {
  const response = await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_SESSION_CODE,
      {groupID, sessionID: sessionId},
    ),
  );
  if (!response?.joinCode) {
    throw new Error('Join code missing from the response');
  }
  if (isStillInFront()) {
    Navigation.navigate(ROUTES.SHARED_SESSION_JOIN.getRoute(response.joinCode));
  }
}

/** Open a session on a group's page that the user is in already. */
async function openGroupSession(
  sessionId: DrinkingSessionId,
  isStillInFront: () => boolean,
): Promise<void> {
  const isOpen = await openJoinedSession(sessionId);
  if (isStillInFront()) {
    navigateToJoinedSession(sessionId, isOpen);
  }
}

export {
  bringGroupIntoSession,
  getGroupSessionErrorKind,
  joinGroupSession,
  openGroupSession,
  startSessionWithGroup,
};
export type {GroupSessionErrorKind, GroupSessionRequest, GroupSessionResult};
