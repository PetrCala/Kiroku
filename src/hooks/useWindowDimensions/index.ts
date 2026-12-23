import {useEffect, useRef} from 'react';
// eslint-disable-next-line no-restricted-imports
import {useWindowDimensions} from 'react-native';
import useDebouncedState from '@hooks/useDebouncedState';
import * as Browser from '@libs/Browser';
import CONST from '@src/CONST';
import type WindowDimensions from './types';

const initalViewportHeight =
  window.visualViewport?.height ?? window.innerHeight;
const tagNamesOpenKeyboard = ['INPUT', 'TEXTAREA'];

/**
 * A wrapper around React Native's useWindowDimensions hook.
 */
export default function (useCachedViewportHeight = false): WindowDimensions {
  const isCachedViewportHeight =
    useCachedViewportHeight && Browser.isMobileWebKit();
  const cachedViewportHeightWithKeyboardRef = useRef(initalViewportHeight);
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();

  const [, cachedViewportHeight, setCachedViewportHeight] = useDebouncedState(
    windowHeight,
    CONST.TIMING.RESIZE_DEBOUNCE_TIME,
  );

  const handleFocusIn = useRef((event: FocusEvent) => {
    const targetElement = event.target as HTMLElement;
    if (tagNamesOpenKeyboard.includes(targetElement.tagName)) {
      setCachedViewportHeight(cachedViewportHeightWithKeyboardRef.current);
    }
  });

  useEffect(() => {
    if (!isCachedViewportHeight) {
      return;
    }

    const handleFocusInValue = handleFocusIn.current;
    window.addEventListener('focusin', handleFocusInValue);
    return () => {
      window.removeEventListener('focusin', handleFocusInValue);
    };
  }, [isCachedViewportHeight]);

  const handleFocusOut = useRef((event: FocusEvent) => {
    const targetElement = event.target as HTMLElement;
    if (tagNamesOpenKeyboard.includes(targetElement.tagName)) {
      setCachedViewportHeight(initalViewportHeight);
    }
  });

  useEffect(() => {
    if (!isCachedViewportHeight) {
      return;
    }

    const handleFocusOutValue = handleFocusOut.current;
    window.addEventListener('focusout', handleFocusOutValue);
    return () => {
      window.removeEventListener('focusout', handleFocusOutValue);
    };
  }, [isCachedViewportHeight]);

  useEffect(() => {
    if (
      !isCachedViewportHeight &&
      windowHeight >= cachedViewportHeightWithKeyboardRef.current
    ) {
      return;
    }
    setCachedViewportHeight(windowHeight);
    // eslint-disable-next-line react-compiler/react-compiler, react-hooks/exhaustive-deps
  }, [windowHeight, isCachedViewportHeight]);

  useEffect(() => {
    if (
      !isCachedViewportHeight ||
      !window.matchMedia('(orientation: portrait)').matches ||
      windowHeight >= initalViewportHeight
    ) {
      return;
    }
    cachedViewportHeightWithKeyboardRef.current = windowHeight;
  }, [isCachedViewportHeight, windowHeight]);

  return {
    windowWidth,
    windowHeight: isCachedViewportHeight ? cachedViewportHeight : windowHeight,
  };
}
