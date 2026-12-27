import {useSyncExternalStore} from 'react';
import {Dimensions} from 'react-native';
import getIsInPhoneFrame from '@libs/getIsInPhoneFrame';

function subscribe(onChange: () => void): () => void {
  const subscription = Dimensions.addEventListener('change', onChange);
  return () => subscription.remove();
}

/**
 * `getIsInPhoneFrame`, kept up to date while the browser window is resized.
 * For what covers the whole window and has to know how wide that really is:
 * `useWindowDimensions` only sees the frame.
 */
function useIsInPhoneFrame(): boolean {
  return useSyncExternalStore(subscribe, getIsInPhoneFrame);
}

export default useIsInPhoneFrame;
