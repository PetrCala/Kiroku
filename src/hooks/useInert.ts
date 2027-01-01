import {useEffect} from 'react';
import type {RefObject} from 'react';
import type {View} from 'react-native';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';

/**
 * Takes everything inside a view out of reach on the web. Without it, Tab still
 * stops at buttons that `aria-hidden` and `pointerEvents` have put away. Those
 * two are enough on a phone, where this does nothing.
 */
function useInert(ref: RefObject<View | null>, isInert: boolean) {
  useEffect(() => {
    if (getPlatform() !== CONST.PLATFORM.WEB) {
      return;
    }
    const element = ref.current as unknown as HTMLElement | null;
    element?.toggleAttribute('inert', isInert);
  }, [ref, isInert]);
}

export default useInert;
