import {useOnyx} from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedSession, JoinedSessionId} from '@src/types/onyx';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

/**
 * A link between sessions as this device holds it, or `undefined`: there's none,
 * the user isn't in it, it hasn't got here (`JoinedSession.openJoinedSession`),
 * or joined sessions are off.
 */
function useJoinedSession(
  joinedID: JoinedSessionId | undefined,
): JoinedSession | undefined {
  const isEnabled = useJoinedSessionsEnabled();
  const [joined] = useOnyx(
    `${ONYXKEYS.COLLECTION.JOINED_SESSION}${joinedID ?? 'none'}`,
  );
  // A change can be pushed for a link before the link itself is here.
  return isEnabled && joinedID && joined?.id ? joined : undefined;
}

export default useJoinedSession;
