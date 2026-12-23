import {useIsFocused} from '@react-navigation/native';
import {useSyncExternalStore} from 'react';
import Visibility from '@libs/Visibility';

/**
 * Whether the user can see this screen: it's the one in front, and the app is
 * too. A list left open in another browser tab, or behind a locked phone, is
 * focused but nobody is looking at it.
 */
function useIsOnScreen(): boolean {
  const isFocused = useIsFocused();
  const isAppVisible = useSyncExternalStore(
    Visibility.onVisibilityChange,
    Visibility.isVisible,
  );
  return isFocused && isAppVisible;
}

export default useIsOnScreen;
