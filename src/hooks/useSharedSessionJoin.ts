import {useCallback, useRef, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useSharedSessionToLeave from '@hooks/useSharedSessionToLeave';
import {getOwnSessionOffer} from '@libs/SharedSessionJoinUtils';
import type {OwnSessionOffer} from '@libs/SharedSessionJoinUtils';
import {getCurrentSharedSessionId} from '@userActions/SharedSession';
import {navigateToJoinedSession} from '@userActions/SessionJoin';
import {
  getJoinErrorKind,
  joinAndOpenSharedSession,
} from '@userActions/SharedSessionJoin';
import type {JoinErrorKind, JoinTarget} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId} from '@src/types/onyx';

type OwnSessionMode = ValueOf<typeof CONST.SHARED_SESSION.OWN_SESSION_MODE>;

type UseSharedSessionJoinParams = {
  /** Where to join: a code, or a pending invite. Nothing is sent without it. */
  target: JoinTarget | undefined;

  /**
   * Whether the signed-in user is friends with the host, as far as this
   * device knows; `undefined` when the host isn't known (an invite that
   * doesn't name one). When `false`, the screen shows the friendship
   * confirmation from the start; otherwise only once the server asks (428).
   */
  isFriendsWithHost: boolean | undefined;

  /** The session's own id, when this device knows it. */
  joiningSessionId?: DrinkingSessionId;
};

type UseSharedSessionJoinResult = {
  /** The joiner's own live session, and what may happen to it. */
  ownSessionOffer: OwnSessionOffer | undefined;

  /** What happens to it when the user joins now. */
  ownSessionMode: OwnSessionMode;

  /** Pick move or keep, where the offer is a choice. */
  setOwnSessionMode: (mode: OwnSessionMode) => void;

  /**
   * What joining does to the live shared session the user is in now, which it
   * takes them out of. `undefined` when they are in none.
   */
  leaveNotice: string | undefined;

  /** Whether joining makes the user friends with the host, and so must say so. */
  shouldConfirmFriendship: boolean;

  /** Whether the join is on its way. */
  isJoining: boolean;

  /** Why the last try failed, if it did; a 428 is not an error here. */
  errorKind: JoinErrorKind | undefined;

  /** Whether the last failed try asked to move the own session in. */
  didRefuseMove: boolean;

  /** Join with what the screen shows, then open the session. */
  join: () => void;
};

/**
 * The part of the Join screen and the invite screen that does the joining
 * (RFC §7.3 and §7.5): the friendship confirmation, the joiner's own live
 * session, and opening the joined session in the live screen.
 *
 * A 428 means the server wants the friendship confirmed and wrote nothing:
 * the screen switches to the confirmation, and the next try confirms. A
 * refused move (409 while moving) switches the choice to keep separate, so
 * the next try can go through.
 *
 * Joining takes the user out of the live shared session they are in. The screen
 * says so first, and the join names that session. When this device didn't know
 * of it, the server names it and writes nothing: the screen then says it too,
 * and the next try leaves it.
 */
function useSharedSessionJoin({
  target,
  isFriendsWithHost,
  joiningSessionId,
}: UseSharedSessionJoinParams): UseSharedSessionJoinResult {
  const [buffered] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const storedSessions = useCurrentUserDrinkingSessions();
  const stored = buffered?.id ? storedSessions?.[buffered.id] : undefined;
  const ownSessionOffer = getOwnSessionOffer(buffered, stored);

  const [chosenMode, setChosenMode] = useState<OwnSessionMode>();
  const [hasServerAskedForFriendship, setHasServerAskedForFriendship] =
    useState(false);
  const [isJoining, setIsJoining] = useState(false);
  // Set at once, so a second tap before the next render sends nothing.
  const isJoiningRef = useRef(false);
  const [errorKind, setErrorKind] = useState<JoinErrorKind>();
  const [didRefuseMove, setDidRefuseMove] = useState(false);
  const [namedSessionId, setNamedSessionId] = useState<DrinkingSessionId>();
  const sessionToLeave = useSharedSessionToLeave({
    exceptSessionId: joiningSessionId,
    namedSessionId,
  });
  const leaveSessionId = sessionToLeave?.sessionId;

  const offeredMode: OwnSessionMode =
    ownSessionOffer?.type === 'keep'
      ? CONST.SHARED_SESSION.OWN_SESSION_MODE.KEEP
      : CONST.SHARED_SESSION.OWN_SESSION_MODE.MOVE;
  // A refused move turns a silent move into keep separate too.
  const ownSessionMode =
    ownSessionOffer?.type === 'keep'
      ? offeredMode
      : (chosenMode ?? offeredMode);
  const shouldConfirmFriendship =
    isFriendsWithHost === false || hasServerAskedForFriendship;

  const join = useCallback(() => {
    if (!target || isJoiningRef.current) {
      return;
    }
    isJoiningRef.current = true;
    setIsJoining(true);
    setErrorKind(undefined);
    setDidRefuseMove(false);
    const isMoving =
      !!ownSessionOffer &&
      ownSessionMode === CONST.SHARED_SESSION.OWN_SESSION_MODE.MOVE;
    joinAndOpenSharedSession(target, {
      confirmFriendship: shouldConfirmFriendship ? true : undefined,
      ownSession: ownSessionOffer
        ? {sessionId: ownSessionOffer.sessionId, mode: ownSessionMode}
        : undefined,
      leaveSessionId,
    })
      .then(({sessionId, isOpen}) => {
        navigateToJoinedSession(sessionId, isOpen);
      })
      .catch((error: unknown) => {
        const kind = getJoinErrorKind(error);
        isJoiningRef.current = false;
        setIsJoining(false);
        if (kind === 'needs_friendship') {
          setHasServerAskedForFriendship(true);
          return;
        }
        const currentSessionId = getCurrentSharedSessionId(error);
        if (currentSessionId && currentSessionId !== leaveSessionId) {
          setNamedSessionId(currentSessionId);
          return;
        }
        if (kind === 'conflict' && isMoving) {
          setDidRefuseMove(true);
          setChosenMode(CONST.SHARED_SESSION.OWN_SESSION_MODE.KEEP);
        }
        setErrorKind(kind);
      });
  }, [
    target,
    ownSessionOffer,
    ownSessionMode,
    shouldConfirmFriendship,
    leaveSessionId,
  ]);

  return {
    ownSessionOffer,
    ownSessionMode,
    setOwnSessionMode: setChosenMode,
    leaveNotice: sessionToLeave?.notice,
    shouldConfirmFriendship,
    isJoining,
    errorKind,
    didRefuseMove,
    join,
  };
}

export default useSharedSessionJoin;
export type {OwnSessionMode, UseSharedSessionJoinResult};
