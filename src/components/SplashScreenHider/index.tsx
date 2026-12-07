import {useCallback, useEffect, useRef} from 'react';
import BootSplash from '@libs/BootSplash';
import type {
  SplashScreenHiderProps,
  SplashScreenHiderReturnType,
} from './types';

// Hides the web #splash div once `shouldHideSplash` flips. When that happens is
// the boot gate's call (`useBootGate`), including the force-hide net that
// matters doubly on web: the #splash div sits at z-index 10000 and swallows
// every pointer event, so a gate that never opened would leave the app visible
// but untappable. This component only hides, and only once.
function SplashScreenHider({
  onHide = () => {},
  shouldHideSplash,
}: SplashScreenHiderProps): SplashScreenHiderReturnType {
  const hideHasBeenCalled = useRef(false);

  const hide = useCallback(() => {
    if (hideHasBeenCalled.current) {
      return;
    }
    hideHasBeenCalled.current = true;
    BootSplash.hide().then(() => onHide());
  }, [onHide]);

  useEffect(() => {
    if (!shouldHideSplash) {
      return;
    }
    hide();
  }, [shouldHideSplash, hide]);

  return null;
}

SplashScreenHider.displayName = 'SplashScreenHider';

export default SplashScreenHider;
