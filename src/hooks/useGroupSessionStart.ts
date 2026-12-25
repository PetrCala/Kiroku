import {useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import DateUtils from '@libs/DateUtils';
import {getFriendsInGroup, getGroupStartKind} from '@libs/GroupUtils';
import type {GroupStartKind} from '@libs/GroupUtils';
import {
  getFriendInviteState,
  getRemainingInviteSlots,
} from '@libs/SessionInviteUtils';
import {
  getDefaultSessionVisibility,
  isSessionPrivate,
} from '@libs/SessionVisibility';
import * as DrinkingSession from '@userActions/DrinkingSession';
import * as GroupSession from '@userActions/GroupSession';
import type {
  GroupSessionErrorKind,
  GroupSessionRequest,
} from '@userActions/GroupSession';
import {getCurrentSharedSessionId} from '@userActions/SharedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId, GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useCurrentUserData from './useCurrentUserData';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';
import useCurrentUserPreferences from './useCurrentUserPreferences';
import {useIsLeavingLiveSession} from './useIsLeavingSession';
import useIsStillInFront from './useIsStillInFront';
import useSharedSessionToLeave from './useSharedSessionToLeave';
import useStoredGroup from './useStoredGroup';

/**
 * How a tap on the button ended:
 * - `started`: the new session is on screen, and the group follows behind it.
 * - `brought`: the user's own session is on the group's page.
 * - `not_invited`: it is, but the invites didn't go out.
 * - `opened`: the session the user is in is on screen.
 * - `failed`: nothing happened. `errorKind` says why, unless `leaveNotice` has
 *   something new to agree to first.
 */
type GroupSessionStartResult =
  'started' | 'brought' | 'not_invited' | 'opened' | 'failed';

type GroupSessionStart = {
  /** What the button does: start a session, bring the group in, or open one */
  kind: GroupStartKind;

  /** The friends in the group who can be invited, all ticked at first */
  friendIDs: UserID[];

  /** Whether the session is private, so the group still sees that it's on */
  isPrivate: boolean;

  /** What leaving the shared session they're in means, to be read first */
  leaveNotice: string | undefined;

  /**
   * Whether a session can be started: not before the user's own sessions have
   * loaded, as on Home.
   */
  isReady: boolean;

  /** A request is on its way */
  isSending: boolean;

  /** Why the last try failed, if it did */
  errorKind: GroupSessionErrorKind | undefined;

  /** Do it, with the friends who are still ticked */
  submit: (friendIDs: UserID[]) => Promise<GroupSessionStartResult>;
};

/** Bring the group into the user's own session. */
async function bringIn(
  request: GroupSessionRequest,
): Promise<GroupSessionStartResult> {
  const {inviteError} = await GroupSession.bringGroupIntoSession(request);
  return inviteError ? 'not_invited' : 'brought';
}

/** Start a session with the group. */
async function start(
  ...params: Parameters<typeof GroupSession.startSessionWithGroup>
): Promise<GroupSessionStartResult> {
  await GroupSession.startSessionWithGroup(...params);
  return 'started';
}

/**
 * Starting a session with a group (docs/groups.md, 4.8): what the button on the
 * group's page does right now, and everything its sheet needs. Starting works
 * without a connection. Bringing the group into a session that's on doesn't.
 */
function useGroupSessionStart(groupID: GroupID | undefined): GroupSessionStart {
  const {auth} = useFirebase();
  const user = auth.currentUser;
  const {group} = useStoredGroup(groupID);
  const userData = useCurrentUserData();
  const preferences = useCurrentUserPreferences();
  const storedSessions = useCurrentUserDrinkingSessions();
  const [liveBuffer] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  // A shared session the user is leaving is over for them.
  const isLeavingLiveSession = useIsLeavingLiveSession();
  const liveSession =
    liveBuffer?.ongoing && !isLeavingLiveSession ? liveBuffer : undefined;
  const liveSessionId = liveSession?.id;
  const [shared] = useOnyx(
    `${ONYXKEYS.COLLECTION.SHARED_SESSION}${liveSessionId ?? 'none'}`,
  );
  const isStillInFront = useIsStillInFront();
  const [isSending, setIsSending] = useState(false);
  const [errorKind, setErrorKind] = useState<GroupSessionErrorKind>();
  const [namedSessionId, setNamedSessionId] = useState<DrinkingSessionId>();

  const kind = getGroupStartKind({
    group,
    liveSessionId,
    liveSession,
    shared,
    userID: user?.uid,
  });
  const sessionToLeave = useSharedSessionToLeave({
    exceptSessionId: liveSessionId,
    namedSessionId,
    isNeeded: kind !== 'open',
  });
  const friendIDs = getFriendsInGroup(
    group,
    user?.uid,
    userData?.friends,
    userData?.blocked,
  )
    .filter(friendID => getFriendInviteState(friendID, shared) === 'selectable')
    .slice(0, getRemainingInviteSlots(shared));

  const fail = (error: unknown): GroupSessionStartResult => {
    const currentSessionId = getCurrentSharedSessionId(error);
    if (currentSessionId && currentSessionId !== sessionToLeave?.sessionId) {
      // The notice says so now, and the next tap agrees to it.
      setNamedSessionId(currentSessionId);
      return 'failed';
    }
    setErrorKind(GroupSession.getGroupSessionErrorKind(error));
    return 'failed';
  };

  const submit = async (
    tickedIDs: UserID[],
  ): Promise<GroupSessionStartResult> => {
    if (isSending || !groupID) {
      return 'failed';
    }
    if (kind === 'open') {
      DrinkingSession.navigateToOngoingSessionScreen();
      return 'opened';
    }
    const request = {
      groupID,
      friendIDs: tickedIDs,
      leaveSessionId: sessionToLeave?.sessionId,
    };
    const sending =
      kind === 'bring' && liveSessionId
        ? bringIn({...request, sessionId: liveSessionId})
        : start(request, user, DateUtils.getCurrentTimezone(), isStillInFront);
    setErrorKind(undefined);
    setIsSending(true);
    const result = await sending.catch(fail);
    setIsSending(false);
    return result;
  };

  return {
    kind,
    friendIDs,
    isPrivate: liveSession
      ? isSessionPrivate(liveSession)
      : getDefaultSessionVisibility(preferences) ===
        CONST.SESSION.VISIBILITY.PRIVATE,
    leaveNotice: sessionToLeave?.notice,
    isReady: storedSessions !== undefined,
    isSending,
    errorKind,
    submit,
  };
}

export default useGroupSessionStart;
export type {GroupSessionStart, GroupSessionStartResult};
