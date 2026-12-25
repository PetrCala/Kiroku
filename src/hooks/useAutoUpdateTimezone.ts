import {useEffect} from 'react';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserData from '@hooks/useCurrentUserData';
import {getCanonicalTimezone, getDeviceTimezone} from '@libs/TimezoneUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import * as UserData from '@userActions/UserData';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import useAppFocusEvent from './useAppFocusEvent';

/**
 * Moves the account to the device's timezone while the account's is automatic, or
 * when it has none yet: once app open has answered, and each time the app comes
 * to the front after that.
 *
 * What's stored on the device before the answer isn't enough to go by. It can be
 * half a record, or say "automatic" when the user has since picked a timezone on
 * another device, and the write would undo that. That can still happen when the
 * app comes to the front, if the pick hasn't reached this device yet.
 *
 * It must never run because the stored timezone changed. The server can refuse
 * the write, which puts the old value back, and a second device in another
 * timezone writes its own. Answering either one with a new write would go on for
 * ever. This way each is tried again the next time the app comes to the front.
 */
function useAutoUpdateTimezone() {
  const currentUserData = useCurrentUserData();
  const [hasAppOpenAnswered] = useOnyx(ONYXKEYS.USER_DATA_HYDRATED);
  const isReady =
    hasAppOpenAnswered === true && !isEmptyObject(currentUserData);

  const updateTimezone = () => {
    if (!isReady) {
      return;
    }

    const {selected, automatic} = currentUserData.timezone ?? {};
    const deviceTimezone = getDeviceTimezone();
    const isUpToDate =
      !!selected &&
      (!automatic || getCanonicalTimezone(selected) === deviceTimezone);
    if (isUpToDate) {
      return;
    }
    UserData.updateAutomaticTimezone({
      automatic: true,
      selected: deviceTimezone,
    });
  };

  useAppFocusEvent(updateTimezone);

  useEffect(() => {
    updateTimezone();
    // `updateTimezone` is left out on purpose, see above.
    // eslint-disable-next-line react-compiler/react-compiler, react-hooks/exhaustive-deps
  }, [isReady]);
}

export default useAutoUpdateTimezone;
