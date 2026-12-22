import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import withoutHeldDrinks from '@libs/withoutHeldDrinks';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  SharedSession,
} from '@src/types/onyx';

type SessionCopies = {
  /** The user's own copy of the session */
  session: DrinkingSession;

  /** The whole shared session, when this device holds it */
  sharedSession: SharedSession | undefined;
};

/**
 * A session's copies as the user sees them: without the drinks they have just
 * removed and can still bring back (`actions/DrinkRemoval`).
 */
function useWithoutHeldDrinks(
  sessionId: DrinkingSessionId,
  {session, sharedSession}: SessionCopies,
): SessionCopies {
  const [held] = useOnyx(ONYXKEYS.HELD_DRINK_REMOVAL);
  // The session screen sets state from a memo on the session while it renders,
  // so a new object on every render would never settle.
  const ownCopy = useMemo(
    () => withoutHeldDrinks(sessionId, session, held),
    [sessionId, session, held],
  );
  const sharedCopy = useMemo(
    () => sharedSession && withoutHeldDrinks(sessionId, sharedSession, held),
    [sessionId, sharedSession, held],
  );
  return {session: ownCopy, sharedSession: sharedCopy};
}

export default useWithoutHeldDrinks;
