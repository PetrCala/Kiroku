import {useRef, useState} from 'react';
import {useFirebase} from '@context/global/FirebaseContext';
import {getOtherJoinedPeople} from '@libs/JoinedSessionUtils';
import type {RoundPerson} from '@libs/JoinedSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import * as DS from '@userActions/DrinkingSession';
import type {
  JoinedSessionFailure,
  JoinedSessionJoin,
  JoinedSessionResult,
} from '@userActions/JoinedSession';
import {navigateToJoinedSession} from '@userActions/SharedSessionJoin';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, JoinedSessionId} from '@src/types/onyx';
import useJoinedSession from './useJoinedSession';
import useOpenJoinedSession from './useOpenJoinedSession';

type UseJoinedJoinParams = {
  /**
   * Sends the join. `leaveCurrent` once the user knows whom they leave. Comes
   * back with nothing when the screen has already dealt with the answer, by
   * asking something else.
   */
  send: (options: {
    leaveCurrent: boolean;
  }) => Promise<JoinedSessionResult<JoinedSessionJoin> | undefined>;

  /** The user's own session that goes in, unless joining makes one */
  ownSession: DrinkingSession | undefined;

  /** The link being joined, when it's known */
  targetJoinedID?: JoinedSessionId;
};

type UseJoinedJoinResult = {
  /**
   * Whom the user leaves by joining: they're in another link, which a session
   * can only be in one of. Empty when the device doesn't know their names, and
   * `undefined` when there's nobody to leave.
   */
  peopleToLeave: RoundPerson[] | undefined;

  /** The own session is a shared one, which has to be left first */
  isInSharedSession: boolean;

  /** Whether the join is on its way, or done and opening what it came to */
  isJoining: boolean;

  /** Why the last try did nothing */
  failure: JoinedSessionFailure | undefined;

  /** Join, and open what the user came for. Agrees to leave `peopleToLeave`. */
  join: () => void;

  /** Forget the last failure, once what it was about has changed */
  clearFailure: () => void;
};

/**
 * Open what a join came to, with Home underneath, so Back doesn't return to an
 * answered question: the live session, the one just made for an evening that is
 * over, to add its drinks, or everybody's entries of that evening.
 */
function openJoined({
  joinedID,
  sessionId,
  isLive,
  sessionToEdit,
}: JoinedSessionJoin): void {
  if (isLive) {
    navigateToJoinedSession(sessionId, true);
    return;
  }
  Navigation.resetToHome();
  if (sessionToEdit) {
    DS.navigateToEditSessionScreen(sessionId, sessionToEdit);
    return;
  }
  Navigation.navigate(ROUTES.JOINED_SESSION.getRoute(joinedID));
}

/**
 * Joining sessions from a screen, by a code or an invite: what stands in the
 * way of it, the join itself, and where it leads.
 */
function useJoinedJoin({
  send,
  ownSession,
  targetJoinedID,
}: UseJoinedJoinParams): UseJoinedJoinResult {
  const {auth} = useFirebase();
  const current = useJoinedSession(ownSession?.joined_id);
  const [isJoining, setIsJoining] = useState(false);
  // Set at once, so a second tap before the next render sends nothing.
  const isJoiningRef = useRef(false);
  const [failure, setFailure] = useState<JoinedSessionFailure>();

  const isElsewhere =
    !!ownSession?.joined_id && ownSession.joined_id !== targetJoinedID;
  // For their names. App open doesn't bring links.
  useOpenJoinedSession(isElsewhere ? ownSession.joined_id : undefined);
  const others = isElsewhere
    ? getOtherJoinedPeople(current, auth.currentUser?.uid)
    : [];
  let peopleToLeave = others.length > 0 ? others : undefined;
  if (failure?.kind === 'leave_joined_required') {
    peopleToLeave = failure.people.length > 0 ? failure.people : others;
  }

  const join = () => {
    if (isJoiningRef.current) {
      return;
    }
    isJoiningRef.current = true;
    setIsJoining(true);
    setFailure(undefined);
    send({leaveCurrent: !!peopleToLeave}).then(result => {
      // Stays busy: the screen is on its way out, and another tap would join
      // a second time.
      if (result?.kind === 'ok') {
        openJoined(result);
        return;
      }
      isJoiningRef.current = false;
      setIsJoining(false);
      setFailure(result);
    });
  };

  return {
    peopleToLeave,
    isInSharedSession:
      ownSession?.shared === true && ownSession.ongoing === true,
    isJoining,
    failure,
    join,
    clearFailure: () => setFailure(undefined),
  };
}

export default useJoinedJoin;
export type {UseJoinedJoinParams, UseJoinedJoinResult};
