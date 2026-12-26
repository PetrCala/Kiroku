import {useFocusEffect} from '@react-navigation/native';
import {useCallback, useRef, useState} from 'react';
import type {LayoutChangeEvent, NativeScrollEvent} from 'react-native';
import {AT_TOP, getNextBackToTop} from './backToTop';

/**
 * Follows a feed's scrolling and says when its button back to the top shows. The
 * rules are in `backToTop`. Everything it returns but `isShown` is for the list.
 */
function useBackToTopButton() {
  const [isShown, setIsShown] = useState(false);
  const stateRef = useRef(AT_TOP);
  const lastOffsetRef = useRef(0);
  const endHeightRef = useRef(0);
  // Not a scroll that a button or a tab started, and on iOS not the one from a
  // tap on the status bar, which comes without a drag.
  const isByUserRef = useRef(true);

  const onScroll = useCallback((event: NativeScrollEvent) => {
    const offset = event.contentOffset.y;
    // Only the user goes down. On web this is what tells that they took over,
    // since a mouse wheel begins no drag.
    if (offset > lastOffsetRef.current) {
      isByUserRef.current = true;
    }
    lastOffsetRef.current = offset;
    stateRef.current = getNextBackToTop(stateRef.current, {
      offset,
      visibleHeight: event.layoutMeasurement.height,
      contentHeight: event.contentSize.height,
      endHeight: endHeightRef.current,
      isByUser: isByUserRef.current,
    });
    setIsShown(stateRef.current.isShown);
  }, []);

  const onUserScrollBegin = useCallback(() => {
    isByUserRef.current = true;
  }, []);
  const onUserScrollEnd = useCallback(() => {
    isByUserRef.current = false;
  }, []);

  const onEndLayout = useCallback(({nativeEvent}: LayoutChangeEvent) => {
    endHeightRef.current = nativeEvent.layout.height;
  }, []);

  const hide = useCallback(() => {
    isByUserRef.current = false;
    stateRef.current = {isShown: false, turningPoint: lastOffsetRef.current};
    setIsShown(false);
  }, []);
  // On Android a frozen list can come back at its top without a scroll event, so
  // the button doesn't outlast a visit.
  useFocusEffect(useCallback(() => hide, [hide]));

  return {
    isShown,
    hide,
    onScroll,
    onUserScrollBegin,
    onUserScrollEnd,
    onEndLayout,
  };
}

export default useBackToTopButton;
