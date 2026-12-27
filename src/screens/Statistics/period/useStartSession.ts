import {useRef} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {useIsLeavingLiveSession} from '@hooks/useIsLeavingSession';
import useLocalize from '@hooks/useLocalize';
import DateUtils from '@libs/DateUtils';
import * as ErrorUtils from '@libs/ErrorUtils';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';

/**
 * Starts a live session and opens it, the way the button on Home does
 * (`StartSessionButtonAndPopover`): with one running already it goes back to
 * that. The menu there closes with the first press. This button stays, so it
 * takes no other press until the first one is done.
 */
function useStartSession(): () => Promise<void> {
  const {auth} = useFirebase();
  const {translate} = useLocalize();
  const [liveSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const isLeavingLiveSession = useIsLeavingLiveSession();
  const hasRunningSession = !!liveSession?.ongoing && !isLeavingLiveSession;
  const isStartingRef = useRef(false);

  return async () => {
    if (isStartingRef.current) {
      return;
    }
    isStartingRef.current = true;
    try {
      await App.setLoadingText(translate('liveSessionScreen.loading'));
      if (!hasRunningSession) {
        await DS.startLiveDrinkingSession(
          auth.currentUser,
          DateUtils.getCurrentTimezone(),
        );
      }
      DS.navigateToOngoingSessionScreen();
    } catch (error) {
      ErrorUtils.raiseAppError(ERRORS.SESSION.START_FAILED, error);
      // The live screen clears it otherwise, and there is none.
      await App.setLoadingText(null);
    }
    isStartingRef.current = false;
  };
}

export default useStartSession;
