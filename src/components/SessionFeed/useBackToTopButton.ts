import {useFocusEffect} from '@react-navigation/native';
import {useCallback, useRef, useState} from 'react';
import type {LayoutChangeEvent, NativeScrollEvent} from 'react-native';
import {AT_TOP, getNextBackToTop} from './backToTop';

/**
 * Follows a feed's scrolling and says when its button back to the top shows. The
 * rules are in `backToTop`. The handlers it returns are for the list.
 */
function useBackToTopButton() {
  const [isShown, setIsShown] = useState(false);
  const stateRef = useRef(AT_TOP);
  const lastOffsetRef = useRef(0);
  const endHeightRef = useRef(0);
  // Not a scroll that a button or a tab started, and on iOS not the one from a
  // tap on the status bar, which comes without a drag.
  const isByUserRef = useRef(true);
  // Android reports momentum for the scrolls we start as well, so only the one
  // that follows a drag is the user's.
  const isReleasedRef = useRef(false);

  const onScroll = useCallback((event: NativeScrollEvent) => {
    const offset = event.contentOffset.y;
    // Only the user goes down: the list never moves to hold its place. On web
    // this is what tells that they took over, since a mouse wheel begins no drag.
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

  const onDragBegin = useCallback(() => {
    isByUserRef.current = true;
  }, []);
  const onDragEnd = useCallback(() => {
    isByUserRef.current = false;
    isReleasedRef.current = true;
  }, []);
  const onMomentumBegin = useCallback(() => {
    isByUserRef.current = isReleasedRef.current;
    isReleasedRef.current = false;
  }, []);
  const onMomentumEnd = useCallback(() => {
    isByUserRef.current = false;
  }, []);

  const onEndLayout = useCallback(({nativeEvent}: LayoutChangeEvent) => {
    endHeightRef.current = nativeEvent.layout.height;
  }, []);

  const hide = useCallback(() => {
    stateRef.current = {isShown: false, turningPoint: lastOffsetRef.current};
    setIsShown(false);
  }, []);
  // On Android a frozen list can come back at its top without a scroll event, so
  // the button doesn't outlast a visit.
  useFocusEffect(useCallback(() => hide, [hide]));

  /** Hides it for a scroll to the top that we start, until the user takes over. */
  const hideForScrollToTop = useCallback(() => {
    isByUserRef.current = false;
    isReleasedRef.current = false;
    hide();
  }, [hide]);

  return {
    isShown,
    hideForScrollToTop,
    onScroll,
    onDragBegin,
    onDragEnd,
    onMomentumBegin,
    onMomentumEnd,
    onEndLayout,
  };
}

export default useBackToTopButton;
