import {useEffect, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useSplashScreenStateContext} from '@context/global/SplashScreenStateContext';
import useTopPlace from '@hooks/useTopPlace';
import Visibility from '@libs/Visibility';
import {tellAboutRefusedWrites} from '@userActions/RefusedWrites';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import {isEmptyObject} from '@src/types/utils/EmptyObject';

/**
 * How long to wait after the last refusal, or after the user got to where the
 * alert may show. Writes queued offline are refused one after another, and that
 * should be one alert.
 */
const SETTLE_MS = 1000;

/**
 * Tells the user when the server refuses a change they made (`refusalError` in
 * `API.write`). By then the change is undone, and the screen it was made on may
 * be long closed, or it was made before a restart.
 *
 * It waits for the user to be looking, and never comes up where drinks are
 * logged. What waits is stored, so closing the app doesn't lose it.
 *
 * Renders nothing.
 */
function RefusedWriteAlert() {
  const [refusedWrites] = useOnyx(ONYXKEYS.REFUSED_WRITES);
  // This is mounted while the boot splash is still up.
  const {splashScreenState} = useSplashScreenStateContext();
  const isVisible = useSyncExternalStore(
    Visibility.onVisibilityChange,
    Visibility.isVisible,
  );
  const place = useTopPlace();
  const canShow =
    splashScreenState === CONST.BOOT_SPLASH_STATE.HIDDEN &&
    isVisible &&
    place !== 'logging' &&
    place !== 'none';

  useEffect(() => {
    if (!canShow || !refusedWrites || isEmptyObject(refusedWrites)) {
      return;
    }
    const timer = setTimeout(() => {
      tellAboutRefusedWrites(refusedWrites);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [canShow, refusedWrites]);

  return null;
}

RefusedWriteAlert.displayName = 'RefusedWriteAlert';

export default RefusedWriteAlert;
