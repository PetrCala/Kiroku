import {useEffect, useRef} from 'react';
import {AppState} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import getPlatform from '@libs/getPlatform';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

/**
 * Sends a deleted session's delete when there's no point in waiting for an undo
 * any longer (`actions/SessionDelete`).
 *
 * - The app was closed during the wait: sent at the next launch. The offer is
 *   gone from the user's mind by then, so it isn't made again.
 * - The app goes to the background: sent at once. Its timers may not run there,
 *   and friends would keep seeing the session until the user came back. Not on
 *   the web: there it only means another tab is in front, the timer runs on,
 *   and the offer should still be there after a look at that tab.
 *
 * Renders nothing.
 */
function HeldSessionDeleteSync() {
  const [held, heldMeta] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);

  // Only what was there at launch is left over. On the web, a record that
  // appears later can be another tab's, which is still offering the undo.
  const hasCheckedRef = useRef(false);
  useEffect(() => {
    if (heldMeta.status !== 'loaded' || hasCheckedRef.current) {
      return;
    }
    hasCheckedRef.current = true;
    if (held) {
      SessionDelete.sendLeftoverSessionDelete(held);
    }
  }, [held, heldMeta.status]);

  useEffect(() => {
    const isWeb = getPlatform() === CONST.PLATFORM.WEB;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'background' || isWeb) {
        return;
      }
      SessionDelete.sendHeldSessionDelete();
    });
    return () => {
      subscription.remove();
      SessionDelete.forgetHeldSessionDelete();
    };
  }, []);

  return null;
}

export default HeldSessionDeleteSync;
