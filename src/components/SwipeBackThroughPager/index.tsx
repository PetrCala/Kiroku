import type SwipeBackThroughPagerProps from './types';

/**
 * Only iOS has a swipe back from the middle of the screen that people expect
 * to work on top of a pager. Elsewhere a drag that starts on one is the pager's.
 */
function SwipeBackThroughPager({children}: SwipeBackThroughPagerProps) {
  return children;
}

SwipeBackThroughPager.displayName = 'SwipeBackThroughPager';

export default SwipeBackThroughPager;
