import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import withoutHeldDrinks from '@libs/withoutHeldDrinks';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  SharedSession,
} from '@src/types/onyx';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

type SessionCopies = {
  /** The user's own copy of the session */
  session: DrinkingSession;

  /** The whole shared session, when this device holds it */
  sharedSession: SharedSession | undefined;
};

/**
 * A session's copies as the user sees them: without the drinks they have just
 * removed and can still bring back (`actions/DrinkRemoval`).
 *
 * A removal from a joined session can't be sent once those are switched off. The
 * drink still counts then, so it shows again instead of being hidden for as long
 * as the record of it is kept.
 */
function useWithoutHeldDrinks(
  sessionId: DrinkingSessionId,
  {session, sharedSession}: SessionCopies,
): SessionCopies {
  const [stored] = useOnyx(ONYXKEYS.HELD_DRINK_REMOVAL);
  const areJoinedSessionsOn = useJoinedSessionsEnabled();
  const held =
    stored?.joinedRemoval && !areJoinedSessionsOn ? undefined : stored;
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
