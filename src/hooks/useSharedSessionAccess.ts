import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {isSchemaV2Session} from '@libs/SessionEntries';
import {
  isSessionAdmin,
  isSharedSession,
  mayInviteToSession,
} from '@libs/SharedSessionUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  SharedSession,
} from '@src/types/onyx';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';
import useSharedSessionsEnabled from './useSharedSessionsEnabled';

type SharedSessionAccess = {
  /**
   * Whether the session is shared: promoted by its host, or joined. Known
   * whatever the `SHARED_SESSIONS` flag says, because what a shared session
   * refuses is the server's rule and outlives the flag.
   */
  isShared: boolean;

  /**
   * The whole shared session (everyone's drinks, the members), while shared
   * sessions are on and this device holds it.
   */
  sharedSession: OnyxEntry<SharedSession>;

  /**
   * Whether the user may end the session: always for their own solo session;
   * for a shared one only as its admin. While the shared document hasn't
   * arrived the admin is unknown, and the end is left to the server to judge
   * rather than hidden from the host.
   */
  canEnd: boolean;

  /**
   * Whether the user may show the join code and invite people now: shared
   * sessions are on, the session is live and on schema 2 (the server promotes
   * nothing else), and it is their own solo session or they may invite to the
   * shared one. Without the shared document the invite screen opens and the
   * server judges, as it does for the end.
   */
  canInvite: boolean;
};

/**
 * What the signed-in user may do with one of their sessions, as far as
 * sharing it goes (Sessions v2 W6a). A shared session refuses a rename, new
 * times, photo changes and a delete (RFC §5.2, W6a), so the screens read
 * `isShared` to leave those out.
 *
 * @param sessionId The session's id
 * @param session The copy on screen: the live or the edit buffer, or the
 *   stored session
 */
function useSharedSessionAccess(
  sessionId: DrinkingSessionId,
  session: DrinkingSession | undefined,
): SharedSessionAccess {
  const {auth} = useFirebase();
  const uid = auth.currentUser?.uid;
  const isEnabled = useSharedSessionsEnabled();
  const storedSession = useCurrentUserDrinkingSessions()?.[sessionId];
  const [sharedDocument] = useOnyx(
    `${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`,
  );

  const isShared =
    isSharedSession(session) ||
    isSharedSession(storedSession) ||
    !!sharedDocument;
  // Only a document with its members says who may do what. A repeat code
  // fetch on a device that never loaded the session patches `join_code` in
  // alone, which marks the session shared and says nothing about its admin.
  const hasMembers = !!sharedDocument?.members;
  const sharedSession = isEnabled ? sharedDocument : undefined;
  const canEnd =
    !isShared || !hasMembers || isSessionAdmin(sharedDocument, uid);
  const mayInvite =
    !isShared || !hasMembers
      ? !!session
      : mayInviteToSession(sharedDocument, uid);
  const canInvite =
    isEnabled && !!session?.ongoing && isSchemaV2Session(session) && mayInvite;

  return {isShared, sharedSession, canEnd, canInvite};
}

export default useSharedSessionAccess;
export type {SharedSessionAccess};
