import {Easing, ReduceMotion} from 'react-native-reanimated';
import type {WithTimingConfig} from 'react-native-reanimated';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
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

/**
 * A card that fades in where another is gliding out waits this long, so that
 * one has started to make room (see `getWaitingCards`).
 */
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
 * How far past the screen the list keeps rows mounted. These are the list's own
 * numbers (FlashList 2.0.3), spelled out because it can't be told to go back to
 * them once it was given another.
 */
const DRAW_DISTANCE = getPlatform() === CONST.PLATFORM.WEB ? 500 : 250;

/**
 * The same while a card arrives. The list drops the row that the new card
 * pushes past this distance, and a card on screen that loses its row is gone
 * at once instead of gliding out. The list may keep as little as 0.6 of the
 * distance below the screen, so this lets a card of 600 push everything on
 * screen out of it.
 */
const ARRIVAL_DRAW_DISTANCE = 1000;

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

/** For each row, how many of `others` are above it. */
function countAbove(keys: string[], others: Set<string>): Map<string, number> {
  const counts = new Map<string, number>();
  let above = 0;
  keys.forEach(key => {
    counts.set(key, above);
    above += others.has(key) ? 1 : 0;
  });
  return counts;
}

/**
 * The cards that are now on the other side of a row which isn't a card and
 * was there before. The friend suggestions keep their place among the first
 * cards, so a card that lands above them sends the one before them to after
 * them. A glide would take that card right across the row, so it doesn't
 * glide: it fades in where it goes, as a new card does.
 *
 * @param previousKeys - the keys of the rows before the change
 * @param rows - the rows now
 * @returns the keys of those cards
 */
function getCrossingCards(
  previousKeys: string[],
  rows: HomeFeedRow[],
): string[] {
  const wasThere = new Set(previousKeys);
  const keys = rows.map(getHomeRowKey);
  const others = new Set(
    keys.filter(
      (key, index) => wasThere.has(key) && !isSessionRow(rows[index]),
    ),
  );
  if (others.size === 0) {
    return [];
  }
  const before = countAbove(previousKeys, others);
  const now = countAbove(keys, others);
  return keys.filter(
    key =>
      wasThere.has(key) && !others.has(key) && before.get(key) !== now.get(key),
  );
}

/**
 * The cards among those that fade in which wait before they do: a row glides
 * out of their place or through it, and they would show under it. A place is
 * free from the start when its row left at once, as a crossing card does, or
 * is gone. A card that waited there would leave it empty for a moment, which
 * with two new cards above the friend suggestions is all of the feed's top.
 * Places are counted in rows, whatever their heights.
 *
 * @param previousKeys - the keys of the rows before the change
 * @param keys - the keys of the rows now
 * @param fading - the keys of the cards that fade in, new or crossing
 * @returns the keys of the cards that wait
 */
function getWaitingCards(
  previousKeys: string[],
  keys: string[],
  fading: string[],
): string[] {
  const isFading = new Set(fading);
  const wasAt = new Map(previousKeys.map((key, index) => [key, index]));
  const isGlidedOver = (place: number) =>
    keys.some((key, index) => {
      const from = wasAt.get(key);
      return (
        from !== undefined &&
        from !== index &&
        !isFading.has(key) &&
        Math.min(from, index) <= place &&
        place <= Math.max(from, index)
      );
    });
  return keys.filter((key, index) => isFading.has(key) && isGlidedOver(index));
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
  ARRIVAL_DRAW_DISTANCE,
  ARRIVAL_FADE_DELAY,
  ARRIVAL_LIFETIME,
  DRAW_DISTANCE,
  getCrossingCards,
  getFeedArrival,
  getWaitingCards,
  GLIDE_CONFIG,
  HIGHLIGHT_FADE_CONFIG,
  HIGHLIGHT_HOLD,
  HIGHLIGHT_OPACITY,
  isFeedTopInView,
  MAX_ARRIVALS,
};
