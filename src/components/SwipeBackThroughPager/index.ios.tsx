import React, {useContext, useMemo} from 'react';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import SwipeBackGestureContext from '@components/SwipeBackGestureContext';
import type SwipeBackThroughPagerProps from './types';

/**
 * Lets a swipe to the right on a pager's first page go back, on a screen with a
 * `SwipeBackGestureDetector`. A scroll view claims every sideways drag that
 * starts on it, at the first page too, where all it does is bounce. So there
 * the two run together, and on any other page the pager has the drag to itself.
 */
function SwipeBackThroughPager({
  isAtStart,
  children,
}: SwipeBackThroughPagerProps) {
  const swipeBack = useContext(SwipeBackGestureContext);
  const pagerGesture = useMemo(() => {
    const native = Gesture.Native();
    return isAtStart && swipeBack
      ? native.simultaneousWithExternalGesture(swipeBack)
      : native;
  }, [isAtStart, swipeBack]);

  if (!swipeBack) {
    return children;
  }
  return <GestureDetector gesture={pagerGesture}>{children}</GestureDetector>;
}

SwipeBackThroughPager.displayName = 'SwipeBackThroughPager';

export default SwipeBackThroughPager;
