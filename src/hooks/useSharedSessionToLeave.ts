import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import getLeaveCurrentNotice from '@libs/getLeaveCurrentNotice';
import {
  getSharedSessionToLeave,
  isPendingRemoval,
} from '@libs/SharedSessionRights';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId} from '@src/types/onyx';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';
import useLocalize from './useLocalize';
import useOpenSharedSession from './useOpenSharedSession';
import useSharedSessionsEnabled from './useSharedSessionsEnabled';

type UseSharedSessionToLeaveParams = {
  /** The session being joined or shared, which is never the one to leave */
  exceptSessionId: DrinkingSessionId | undefined;

  /**
   * The session the server named when it refused (`leave_current_required`).
   * It knows better than this device, which may have missed a join elsewhere.
   */
  namedSessionId?: DrinkingSessionId;

  /** Set to false when nothing is left to join or share. */
  isNeeded?: boolean;
};

type SessionToLeave = {
  /** Its id, to send as `leaveSessionId` */
  sessionId: DrinkingSessionId;

  /**
   * What leaving it means, to be read before the user confirms. `undefined`
   * when they have left it here already and only the server has yet to hear.
   */
  notice: string | undefined;
};

/**
 * The live shared session the user leaves by joining or sharing another one
 * (Sessions v2 W6b): one at a time. `undefined` when they are in none, and then
 * joining and sharing need nothing more.
 */
function useSharedSessionToLeave({
  exceptSessionId,
  namedSessionId,
  isNeeded = true,
}: UseSharedSessionToLeaveParams): SessionToLeave | undefined {
  const {auth} = useFirebase();
  const uid = auth?.currentUser?.uid;
  const isEnabled = useSharedSessionsEnabled();
  const {translate} = useLocalize();
  const storedSessions = useCurrentUserDrinkingSessions();
  const [sharedSessions] = useOnyx(ONYXKEYS.COLLECTION.SHARED_SESSION);

  const sessionId =
    isEnabled && isNeeded
      ? (namedSessionId ??
        getSharedSessionToLeave(
          storedSessions,
          sharedSessions,
          uid,
          exceptSessionId,
        )?.sessionId)
      : undefined;
  // The whole session says who the host is, and who would be the next one.
  useOpenSharedSession(sessionId, !!sessionId);

  if (!sessionId) {
    return undefined;
  }
  const shared =
    sharedSessions?.[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`];
  return {
    sessionId,
    notice: isPendingRemoval(shared, uid)
      ? undefined
      : getLeaveCurrentNotice(
          shared,
          storedSessions?.[sessionId],
          uid,
          translate,
        ),
  };
}

export default useSharedSessionToLeave;
export type {SessionToLeave};
