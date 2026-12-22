import {useCallback, useRef, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import {getOwnSessionOffer} from '@libs/SharedSessionJoinUtils';
import type {OwnSessionOffer} from '@libs/SharedSessionJoinUtils';
import {
  getJoinErrorKind,
  joinAndOpenSharedSession,
  navigateToJoinedSession,
} from '@userActions/SharedSessionJoin';
import type {JoinErrorKind, JoinTarget} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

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
};

type UseSharedSessionJoinResult = {
  /** The joiner's own live session, and what may happen to it. */
  ownSessionOffer: OwnSessionOffer | undefined;

  /** What happens to it when the user joins now. */
  ownSessionMode: OwnSessionMode;

  /** Pick move or keep, where the offer is a choice. */
  setOwnSessionMode: (mode: OwnSessionMode) => void;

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
 */
function useSharedSessionJoin({
  target,
  isFriendsWithHost,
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
        if (kind === 'conflict' && isMoving) {
          setDidRefuseMove(true);
          setChosenMode(CONST.SHARED_SESSION.OWN_SESSION_MODE.KEEP);
        }
        setErrorKind(kind);
      });
  }, [target, ownSessionOffer, ownSessionMode, shouldConfirmFriendship]);

  return {
    ownSessionOffer,
    ownSessionMode,
    setOwnSessionMode: setChosenMode,
    shouldConfirmFriendship,
    isJoining,
    errorKind,
    didRefuseMove,
    join,
  };
}

export default useSharedSessionJoin;
export type {OwnSessionMode, UseSharedSessionJoinResult};
