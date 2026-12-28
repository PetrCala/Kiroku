import {Easing, ReduceMotion} from 'react-native-reanimated';
import type {WithTimingConfig} from 'react-native-reanimated';
import {getHomeRowKey, isSessionRow} from './suggestionsRow';
import type {HomeFeedRow} from './suggestionsRow';

/**
 * A session that lands in the Home feed while it's showing: the cards that were
 * there glide down to make room, and the new one fades in with a highlight that
 * fades away. Here is what counts as landing, and how long each part takes.
 */

/** More cards than this at once are a new feed, which doesn't glide. */
const MAX_ARRIVALS = 2;

/** How a card that was there moves to its new place. */
const GLIDE_CONFIG: WithTimingConfig = {
  duration: 280,
  easing: Easing.bezier(0.2, 0, 0, 1),
};

/** The new card waits this long, so the others have started to make room. */
const ARRIVAL_FADE_DELAY = 80;

/** How strong the highlight is at first, and for how long it stays so. */
const HIGHLIGHT_OPACITY = 0.3;
const HIGHLIGHT_HOLD = 490;

/** Nothing moves in it, so Reduce Motion doesn't skip it. */
const HIGHLIGHT_FADE_CONFIG: WithTimingConfig = {
  duration: 910,
  easing: Easing.out(Easing.ease),
  reduceMotion: ReduceMotion.Never,
};

/**
 * How long a card counts as just arrived: until its highlight is gone. Cards
 * that move in that time glide too, as the new one may still be settling.
 */
const ARRIVAL_LIFETIME =
  HIGHLIGHT_HOLD + (HIGHLIGHT_FADE_CONFIG.duration ?? 0) + 100;

/**
 * The cards that came between rows that were there, if they are few enough to
 * make room for. Rows after the last one that was there move nothing, so a
 * later page is never an arrival, and neither is a first load.
 *
 * @param previousKeys - the keys of the rows before the change
 * @param rows - the rows now
 * @returns the keys of the new cards, or nothing when the change doesn't glide
 */
function getFeedArrival(
  previousKeys: string[],
  rows: HomeFeedRow[],
): string[] | undefined {
  const wasThere = new Set(previousKeys);
  const keys = rows.map(getHomeRowKey);
  const lastKept = keys.reduce(
    (last, key, index) => (wasThere.has(key) ? index : last),
    -1,
  );
  const arrived = keys.filter(
    (key, index) =>
      index < lastKept && !wasThere.has(key) && isSessionRow(rows[index]),
  );
  return arrived.length > 0 && arrived.length <= MAX_ARRIVALS
    ? arrived
    : undefined;
}

/**
 * Whether the place where the feed's first card starts is on screen.
 *
 * @param scrollY - how far the list is scrolled
 * @param feedTop - where the first card starts in the list's content
 * @param visibleHeight - how much of the list is in view
 */
function isFeedTopInView(
  scrollY: number,
  feedTop: number | undefined,
  visibleHeight: number | undefined,
): boolean {
  if (feedTop === undefined || visibleHeight === undefined) {
    return false;
  }
  return scrollY <= feedTop && feedTop < scrollY + visibleHeight;
}

export {
  ARRIVAL_FADE_DELAY,
  ARRIVAL_LIFETIME,
  getFeedArrival,
  GLIDE_CONFIG,
  HIGHLIGHT_FADE_CONFIG,
  HIGHLIGHT_HOLD,
  HIGHLIGHT_OPACITY,
  isFeedTopInView,
  MAX_ARRIVALS,
};
