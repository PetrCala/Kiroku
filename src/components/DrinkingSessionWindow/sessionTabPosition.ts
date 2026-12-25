import CONST from '@src/CONST';
import type {SessionTab} from './SessionTabs';

/**
 * How far the session screen's pager (`SessionTabPager`) is from the first tab
 * to the second. It rests on one of these and is in between while it moves.
 */
const ADD_POSITION = 0;
const DETAILS_POSITION = 1;

/** Letting go this fast, in px per second, goes the way the finger was going. */
const FLING_VELOCITY = 500;
/** Letting go slower than that switches the tab once this share of the width is dragged. */
const SWITCH_SHARE = 0.3;

/** Where the pager rests while a tab is on screen. */
function getTabPosition(tab: SessionTab): number {
  return tab === CONST.SESSION.SCREEN_TABS.DETAILS
    ? DETAILS_POSITION
    : ADD_POSITION;
}

/**
 * Where the pager comes to rest once the finger lets go.
 *
 * A fling goes the way the finger was going, so a swipe can still be taken
 * back by flicking it the other way. A slow release switches the tab only
 * after a good part of the width.
 *
 * @param position Where the pager is now
 * @param restingPosition Where it rested, or was heading, before the drag
 * @param velocityX The finger's speed, negative to the left
 */
function getSettledPosition(
  position: number,
  restingPosition: number,
  velocityX: number,
): number {
  'worklet';

  if (velocityX < -FLING_VELOCITY) {
    return DETAILS_POSITION;
  }
  if (velocityX > FLING_VELOCITY) {
    return ADD_POSITION;
  }
  if (Math.abs(position - restingPosition) < SWITCH_SHARE) {
    return restingPosition;
  }
  return position > restingPosition ? DETAILS_POSITION : ADD_POSITION;
}

export {ADD_POSITION, DETAILS_POSITION, getSettledPosition, getTabPosition};
