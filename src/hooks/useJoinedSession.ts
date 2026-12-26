import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {isInJoinedSession} from '@libs/JoinedSessionUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedSession, JoinedSessionId} from '@src/types/onyx';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

/**
 * A link between sessions as this device holds it, or `undefined`: there's none,
 * the user isn't in it, it hasn't got here (`useOpenJoinedSession` reads it), or
 * joined sessions are off.
 */
function useJoinedSession(
  joinedID: JoinedSessionId | undefined,
): JoinedSession | undefined {
  const isEnabled = useJoinedSessionsEnabled();
  const {auth} = useFirebase();
  const [joined] = useOnyx(
    `${ONYXKEYS.COLLECTION.JOINED_SESSION}${joinedID ?? 'none'}`,
  );
  // News of one person can be pushed for a link before the link itself is here,
  // and has that person alone in it. The user is in every whole one.
  return isEnabled &&
    joinedID &&
    isInJoinedSession(joined, auth?.currentUser?.uid)
    ? joined
    : undefined;
}

export default useJoinedSession;
