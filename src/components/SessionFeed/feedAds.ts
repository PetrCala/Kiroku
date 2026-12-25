import type {PlusAdId} from '@libs/Plus/plan';
import {compareFeedItems} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {getFeedCardType, getFeedItemKey} from './feedList';

/**
 * Where our own ads go in the Home feed (docs/premium.md, 4). An ad is a row of
 * its own between two sessions, and the sessions don't know about it: what the
 * feed counts, marks as seen and pages through is still the list without them.
 */

/** A place for an ad, decided once and then kept. */
type FeedAdSlot = {
  /** Which of the feed's places it is, from the top. The row's key */
  index: number;

  id: PlusAdId;

  /**
   * The session it follows. Kept as the session and not as a number, so that new
   * ones on top don't move the ad away from the sessions around it.
   */
  after: SessionFeedItem;
};

/** An ad's row in the list. */
type FeedAdRow = {adSlot: FeedAdSlot};

type FeedRow = SessionFeedItem | FeedAdRow;

/** The ads there are to place, and where the feed has room for them. */
type FeedAdOffer = {
  /** The ads, the one that's due first */
  ids: PlusAdId[];

  /** How many sessions are above each place (`feedAdPositions`) */
  positions: number[];
};

function isFeedAd(row: FeedRow): row is FeedAdRow {
  return 'adSlot' in row;
}

function getFeedRowKey(row: FeedRow): string {
  return isFeedAd(row) ? `plus-ad-${row.adSlot.index}` : getFeedItemKey(row);
}

/** An ad is never recycled into a session's card, nor the other way round. */
function getFeedRowType(row: FeedRow): string {
  return isFeedAd(row) ? 'ad' : getFeedCardType(row);
}

/** Whether two lists have the same sessions at the same places. */
function isSameFeed(items: SessionFeedItem[], others: SessionFeedItem[]) {
  return (
    items === others ||
    (items.length === others.length &&
      items.every((item, index) => compareFeedItems(item, others[index]) === 0))
  );
}

/** How many sessions are above the ad now. The one it follows may be gone. */
function getSessionsAbove(
  items: SessionFeedItem[],
  {after}: FeedAdSlot,
): number {
  const firstBelow = items.findIndex(item => compareFeedItems(item, after) > 0);
  return firstBelow === -1 ? items.length : firstBelow;
}

/**
 * The feed with its ads. Never one at the top, at the end or right after
 * another, whatever was deleted around it. Without ads it's the same list.
 */
function placeFeedAds(
  items: SessionFeedItem[],
  slots: FeedAdSlot[],
): FeedRow[] {
  const adsBySession = new Map<number, FeedAdSlot>();
  slots.forEach(slot => {
    const sessionsAbove = getSessionsAbove(items, slot);
    if (
      sessionsAbove > 0 &&
      sessionsAbove < items.length &&
      !adsBySession.has(sessionsAbove)
    ) {
      adsBySession.set(sessionsAbove, slot);
    }
  });
  if (adsBySession.size === 0) {
    return items;
  }
  return items.flatMap((item, index): FeedRow[] => {
    const adSlot = adsBySession.get(index);
    return adSlot ? [{adSlot}, item] : [item];
  });
}

/** The ads that are on the screen or above it. */
function getPassedFeedAds(
  items: SessionFeedItem[],
  slots: FeedAdSlot[],
  lastVisibleRow: number,
): FeedAdSlot[] {
  const passedRows = placeFeedAds(items, slots).slice(0, lastVisibleRow + 1);
  const passed = passedRows.flatMap(row => (isFeedAd(row) ? [row.adSlot] : []));
  return passed.length === slots.length ? slots : passed;
}

/**
 * Puts an ad into every place that hasn't got one, as long as it's below the
 * screen: nothing that somebody is looking at, or has scrolled past, ever moves
 * for an ad. A place they're already past stays empty.
 */
function addFeedAds(
  items: SessionFeedItem[],
  slots: FeedAdSlot[],
  {ids, positions}: FeedAdOffer,
  lastVisibleRow: number,
): FeedAdSlot[] {
  let next = slots;
  positions.forEach((position, index) => {
    const id = ids.at(index % ids.length);
    if (!id || next.some(slot => slot.index === index)) {
      return;
    }
    // New sessions on top push an ad down. The one after it keeps its distance.
    const previous = next.find(slot => slot.index === index - 1);
    const sessionsAbove = previous
      ? Math.max(
          position,
          getSessionsAbove(items, previous) +
            position -
            (positions.at(index - 1) ?? 0),
        )
      : position;
    const row =
      sessionsAbove +
      next.filter(slot => getSessionsAbove(items, slot) < sessionsAbove).length;
    const isAtAnEnd = sessionsAbove < 1 || sessionsAbove >= items.length;
    const after = items.at(sessionsAbove - 1);
    if (!after || isAtAnEnd || row <= lastVisibleRow) {
      return;
    }
    next = [...next, {index, id, after}];
  });
  return next;
}

export {
  addFeedAds,
  getFeedRowKey,
  getFeedRowType,
  getPassedFeedAds,
  isFeedAd,
  isSameFeed,
  placeFeedAds,
};
export type {FeedAdOffer, FeedAdRow, FeedAdSlot, FeedRow};
