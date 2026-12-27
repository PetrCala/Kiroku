import CONST from '@src/CONST';
import type {SessionTab} from './SessionTabs';

const {ADD, DETAILS, EVERYONE} = CONST.SESSION.SCREEN_TABS;

/**
 * The tabs from left to right. The pager (`SessionTabPager`) rests on the place
 * of one of them here, and is in between while it moves. The last one is there
 * only while the user is out with somebody.
 */
const TAB_ORDER: SessionTab[] = [ADD, DETAILS, EVERYONE];

/** Two pages by their places, the left one first. */
type PagePair = {low: number; high: number};

/** Letting go this fast, in px per second, goes the way the finger was going. */
const FLING_VELOCITY = 500;
/** Letting go slower than that switches the tab once this share of the width is dragged. */
const SWITCH_SHARE = 0.3;

/** The tabs of a session screen, from left to right. */
function getSessionTabs(isTogether: boolean): SessionTab[] {
  return isTogether ? TAB_ORDER : TAB_ORDER.filter(tab => tab !== EVERYONE);
}

/** Where the pager rests while a tab is on screen. */
function getTabPosition(tab: SessionTab): number {
  return TAB_ORDER.indexOf(tab);
}

/** The tab the pager rests on. */
function getTabAt(position: number): SessionTab {
  return TAB_ORDER.at(position) ?? ADD;
}

/**
 * How far a swipe can go: one page to either side of where the pager rests, or
 * is heading, and never past the last one.
 *
 * @param crossing The pages the pager is sliding between when it goes past
 *   another one, see `getPageOffset`
 */
function getSwipeReach(
  restingPosition: number,
  lastPosition: number,
  crossing: PagePair | null,
): PagePair {
  'worklet';

  return (
    crossing ?? {
      low: Math.max(0, restingPosition - 1),
      high: Math.min(lastPosition, restingPosition + 1),
    }
  );
}

/**
 * How many widths a page is from the middle of the screen. It's out of sight from
 * one on.
 *
 * From the first tab to the third the pager goes past the second. The two then
 * lie side by side, as neighbours do, and what's between them stays out of the
 * way: it would only flash by.
 */
function getPageOffset(
  page: number,
  position: number,
  crossing: PagePair | null,
): number {
  'worklet';

  if (!crossing) {
    return page - position;
  }
  const progress = (position - crossing.low) / (crossing.high - crossing.low);
  if (page === crossing.low) {
    return -progress;
  }
  return page === crossing.high ? 1 - progress : 1;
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
 * @param reach How far the swipe can go
 */
function getSettledPosition(
  position: number,
  restingPosition: number,
  velocityX: number,
  reach: PagePair,
): number {
  'worklet';

  if (velocityX < -FLING_VELOCITY) {
    return position < restingPosition ? restingPosition : reach.high;
  }
  if (velocityX > FLING_VELOCITY) {
    return position > restingPosition ? restingPosition : reach.low;
  }
  const next = position > restingPosition ? reach.high : reach.low;
  const dragged = Math.abs(position - restingPosition);
  return dragged < SWITCH_SHARE * Math.abs(next - restingPosition)
    ? restingPosition
    : next;
}

export {
  getPageOffset,
  getSessionTabs,
  getSettledPosition,
  getSwipeReach,
  getTabAt,
  getTabPosition,
};
export type {PagePair};
