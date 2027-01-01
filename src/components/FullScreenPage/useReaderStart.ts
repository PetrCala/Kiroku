import {useEffect} from 'react';
import type {RefObject} from 'react';
import {AccessibilityInfo} from 'react-native';
import type {HostInstance} from 'react-native';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';

/**
 * Starts a screen reader at one thing on a page over the app, as the page is
 * all the way up. The web's focus has a trap, which goes there by itself.
 */
function useReaderStart(
  ref: RefObject<HostInstance | null>,
  isUp: boolean,
): void {
  useEffect(() => {
    if (!isUp || !ref.current || getPlatform() === CONST.PLATFORM.WEB) {
      return;
    }
    AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
  }, [ref, isUp]);
}

export default useReaderStart;
