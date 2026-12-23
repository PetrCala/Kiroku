import {useSyncExternalStore} from 'react';
import Visibility from '@libs/Visibility';

/** Whether the app is on screen: active on a phone, a visible tab on web. */
function useIsAppVisible(): boolean {
  return useSyncExternalStore(
    Visibility.onVisibilityChange,
    Visibility.isVisible,
  );
}

export default useIsAppVisible;
