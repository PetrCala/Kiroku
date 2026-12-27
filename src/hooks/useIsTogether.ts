import {useFirebase} from '@context/global/FirebaseContext';
import {getOtherJoinedPeople} from '@libs/JoinedSessionUtils';
import {isSharedSession} from '@libs/SharedSessionUtils';
import type {DrinkingSession} from '@src/types/onyx';
import useJoinedSession from './useJoinedSession';

/**
 * Whether somebody else's session is joined with the user's, still running or
 * over. That's when the live screen has the "Together" tab, and its people button
 * opens that instead of inviting. Somebody who was only asked doesn't count, and
 * nobody does until the link is on this device.
 *
 * @param session - `undefined` for one that isn't live
 */
function useIsTogether(session: DrinkingSession | undefined): boolean {
  const {auth} = useFirebase();
  const joined = useJoinedSession(
    session && !isSharedSession(session) ? session.joined_id : undefined,
  );
  return getOtherJoinedPeople(joined, auth?.currentUser?.uid).length > 0;
}

export default useIsTogether;
