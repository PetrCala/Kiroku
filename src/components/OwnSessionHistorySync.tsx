import {useEffect} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import useNetwork from '@hooks/useNetwork';
import * as DrinkingSession from '@userActions/DrinkingSession';
import ONYXKEYS from '@src/ONYXKEYS';

/**
 * App open ships only the recent months so the boot stays fast (see
 * `SessionWindow`). Once it has landed, this reads the rest of the signed-in
 * user's history, so the whole of it is on the device to use offline: without
 * it the calendar shows unread months as alcohol-free and Statistics totals
 * fall short.
 *
 * Renders nothing. Mounted alongside the authenticated app rather than in a
 * screen, because a blurred tab is frozen and would not react.
 */
function OwnSessionHistorySync() {
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const [loadedFromByUser] = useOnyx(ONYXKEYS.SESSIONS_LOADED_FROM);
  const {isOffline} = useNetwork();
  // A floor above 0 means app open has answered and older sessions may exist.
  // Only whether there is one matters, so a screen deepening the window while
  // this read is under way does not start a second one.
  const isPartial = !!(userID && loadedFromByUser?.[userID]);

  useEffect(() => {
    if (!userID || !isPartial || isOffline) {
      return;
    }
    DrinkingSession.readFullSessionHistory(userID);
  }, [userID, isPartial, isOffline]);

  return null;
}

OwnSessionHistorySync.displayName = 'OwnSessionHistorySync';

export default OwnSessionHistorySync;
