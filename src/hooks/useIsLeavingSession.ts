import {useCallback} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {isPendingRemoval} from '@libs/SharedSessionRights';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  SharedSession,
} from '@src/types/onyx';

const liveSessionIdSelector = (session: OnyxEntry<DrinkingSession>) =>
  session?.ongoing ? session.id : undefined;

/**
 * Whether the user is on their way out of a shared session: they left it on
 * this device, and the server hasn't confirmed it yet (Sessions v2 RFC §5.4).
 *
 * Nothing about the session changes until it does, so a session the user is
 * done with still reads as their live one. What shows the live session asks
 * this, and treats it as over.
 */
function useIsLeavingSession(
  sessionId: DrinkingSessionId | undefined,
): boolean {
  const {auth} = useFirebase();
  const uid = auth.currentUser?.uid;
  const isLeavingSelector = useCallback(
    (shared: OnyxEntry<SharedSession>) => isPendingRemoval(shared, uid),
    [uid],
  );
  const [isLeaving = false] = useOnyx(
    // An id no session has, for when there is no session to ask about.
    `${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId ?? 'none'}`,
    {
      allowDynamicKey: true,
      canBeMissing: true,
      selector: isLeavingSelector,
    },
    [uid],
  );
  return isLeaving;
}

/** `useIsLeavingSession` for the session in the live buffer. */
function useIsLeavingLiveSession(): boolean {
  const [liveSessionID] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA, {
    canBeMissing: true,
    selector: liveSessionIdSelector,
  });
  return useIsLeavingSession(liveSessionID);
}

export default useIsLeavingSession;
export {useIsLeavingLiveSession};
