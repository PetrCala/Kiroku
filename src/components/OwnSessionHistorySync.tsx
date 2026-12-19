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
 * The history is kept across launches, so on most of them there is nothing to
 * read: app open leaves the older sessions in place and the floor stays at 0.
 * This only runs when the floor is above 0 after app open, which is the first
 * launch on a device, and any launch where the older sessions could not be
 * shown to be current.
 *
 * Renders nothing. Mounted alongside the authenticated app rather than in a
 * screen, because a blurred tab is frozen and would not react.
 */
function OwnSessionHistorySync() {
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const [loadedFromByUser] = useOnyx(ONYXKEYS.SESSIONS_LOADED_FROM);
  // The floor outlives a launch, so one above 0 can be there before this
  // launch's app open has answered. The read has to wait for that answer: it
  // stops at the floor, and app open may be about to move it.
  const [hasAppOpenAnswered] = useOnyx(ONYXKEYS.USER_DATA_HYDRATED);
  const {isOffline} = useNetwork();
  // A floor above 0 means older sessions may exist. Only whether there is one
  // matters, so a screen deepening the window while this read is under way
  // does not start a second one.
  const isPartial = !!(userID && loadedFromByUser?.[userID]);

  useEffect(() => {
    if (!userID || !isPartial || !hasAppOpenAnswered || isOffline) {
      return;
    }
    DrinkingSession.readFullSessionHistory(userID);
  }, [userID, isPartial, hasAppOpenAnswered, isOffline]);

  return null;
}

OwnSessionHistorySync.displayName = 'OwnSessionHistorySync';

export default OwnSessionHistorySync;
