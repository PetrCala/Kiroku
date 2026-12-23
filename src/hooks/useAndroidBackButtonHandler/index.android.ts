import {useFocusEffect} from '@react-navigation/native';
import {useCallback, useEffect, useRef} from 'react';
import {BackHandler} from 'react-native';
import type UseAndroidBackButtonHandlerCallback from './types';

/**
 * Handles the hardware back button while the screen is focused. A screen under
 * another one stays mounted, and back is not its to handle there.
 *
 * The callback may change on every render, and the latest one runs. Android
 * asks the newest listener first, so the subscription itself stays put:
 * renewing it on a render would move it ahead of a modal opened since.
 */
function useAndroidBackButtonHandler(
  callback: UseAndroidBackButtonHandlerCallback,
) {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => callbackRef.current(),
      );
      return () => subscription.remove();
    }, []),
  );
}

export default useAndroidBackButtonHandler;
