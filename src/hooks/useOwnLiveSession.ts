import {useOnyx} from 'react-native-onyx';
import {getOngoingSessionId} from '@libs/DrinkingSessionUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';

/**
 * The user's session that is running now, wherever it was started. The same one
 * a join takes (`actions/JoinedSession`).
 */
function useOwnLiveSession(): DrinkingSession | undefined {
  const [live] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const sessions = useCurrentUserDrinkingSessions();
  if (live?.id && live.ongoing) {
    return live;
  }
  const storedID = getOngoingSessionId(sessions);
  return storedID ? sessions?.[storedID] : undefined;
}

export default useOwnLiveSession;
