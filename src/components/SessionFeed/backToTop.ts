/**
 * When the button back to the top of the feed shows (docs/session-feed.md, 8.2).
 * It waits until the user is deep in the feed and turns back up, and goes as
 * soon as they read on.
 */

/** How deep the user has to have been, in heights of the visible part. */
const SHOW_AFTER_SCREENS = 3;

/** This close to the top there's nothing to save them. */
const HIDE_WITHIN_SCREENS = 1;

/** How far up counts as turning back, and how far down as reading on. */
const TURN_BACK_DISTANCE = 48;
const READ_ON_DISTANCE = 24;

type BackToTopState = {
  isShown: boolean;

  /**
   * What the next turn is measured from: the deepest the user has been since the
   * button went, or while it shows, the highest since it came.
   */
  turningPoint: number;
};

type FeedPosition = {
  /** How far the list is scrolled. On iOS it can run past either end */
  offset: number;

  /** How much of the list is in view */
  visibleHeight: number;

  /** How tall all of it is */
  contentHeight: number;

  /** How tall the end of the feed is, which has a way up of its own */
  endHeight: number;

  /** Whether the user is the one who scrolls. Else it can't bring the button */
  isByUser: boolean;
};

const AT_TOP: BackToTopState = {isShown: false, turningPoint: 0};

function getNextBackToTop(
  {isShown, turningPoint}: BackToTopState,
  {offset, visibleHeight, contentHeight, endHeight, isByUser}: FeedPosition,
): BackToTopState {
  // Springing back from past the end isn't turning back.
  const lastPosition = Math.max(0, contentHeight - visibleHeight);
  const position = Math.min(Math.max(0, offset), lastPosition);

  const isNearTop = position < HIDE_WITHIN_SCREENS * visibleHeight;
  const isEndInView = lastPosition - position < endHeight;

  if (isShown) {
    const highest = Math.min(turningPoint, position);
    const isReadingOn = position - highest >= READ_ON_DISTANCE;
    return isNearTop || isEndInView || isReadingOn
      ? {isShown: false, turningPoint: position}
      : {isShown: true, turningPoint: highest};
  }

  if (isNearTop || !isByUser) {
    return {isShown: false, turningPoint: position};
  }
  // A feed that got shorter can't have been scrolled further than it goes now.
  const deepest = Math.min(Math.max(turningPoint, position), lastPosition);
  const hasTurnedBack =
    deepest >= SHOW_AFTER_SCREENS * visibleHeight &&
    deepest - position >= TURN_BACK_DISTANCE;
  return hasTurnedBack && !isEndInView
    ? {isShown: true, turningPoint: position}
    : {isShown: false, turningPoint: deepest};
}

export {AT_TOP, getNextBackToTop};
export type {BackToTopState, FeedPosition};
