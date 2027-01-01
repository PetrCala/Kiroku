import {useEffect} from 'react';
import {BackHandler} from 'react-native';
import useKeyboardShortcut from '@hooks/useKeyboardShortcut';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';

/**
 * Lets Escape and Android's back button close a page over the app, for as long
 * as it's all the way up. Before and after that they're for what's below.
 *
 * @param close - The same function on every render. A new one would subscribe
 *   again, and get ahead of whatever has come up since
 */
function useClosePage(isUp: boolean, close: () => void): void {
  useKeyboardShortcut(CONST.KEYBOARD_SHORTCUTS.ESCAPE, close, {isActive: isUp});
  useEffect(() => {
    if (!isUp || getPlatform() !== CONST.PLATFORM.ANDROID) {
      return;
    }
    // The last one to listen is the first to hear, so it goes before Home.
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        close();
        return true;
      },
    );
    return () => subscription.remove();
  }, [isUp, close]);
}

export default useClosePage;
