import type {PlusAdId} from '@libs/Plus/plan';
import {
  compareFeedItems,
  getFeedEntryItems,
  getFeedEntryKey,
} from '@libs/SessionFeed';
import type {FeedEntry, SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import {getFeedEntryType} from './feedList';

/**
 * Where our own ads go in the Home feed (docs/premium.md, 4). An ad is a row of
 * its own between two cards, and the sessions don't know about it: what the
 * feed counts, marks as seen and pages through is still the list without them.
 * Sessions had together are one card (docs/joined-sessions.md), so they count
 * as one here too.
 */

/** A place for an ad, decided once and then kept. */
type FeedAdSlot = {
  /** Which of the feed's places it is, from the top. The row's key */
  index: number;

  id: PlusAdId;

  /**
   * The session it follows: of a card for several, the one the card stands by.
   * Kept as the session and not as a number, so that new ones on top don't move
   * the ad away from the sessions around it. Only the place of the friend
   * suggestions does (`keepOffSuggestions`).
   */
  after: SessionFeedItem;
};

/** An ad's row in the list. */
type FeedAdRow = {adSlot: FeedAdSlot};

type FeedRow = FeedEntry | FeedAdRow;

/** The ads there are to place, and where the feed has room for them. */
type FeedAdOffer = {
  /** The ads, the one that's due first */
  ids: PlusAdId[];

  /** How many cards are above each place (`feedAdPositions`) */
  positions: number[];
};

function isFeedAd(row: FeedRow): row is FeedAdRow {
  return 'adSlot' in row;
}

function getFeedRowKey(row: FeedRow): string {
  return isFeedAd(row) ? `plus-ad-${row.adSlot.index}` : getFeedEntryKey(row);
}

/** An ad is never recycled into a session's card, nor the other way round. */
function getFeedRowType(row: FeedRow): string {
  return isFeedAd(row) ? 'ad' : getFeedEntryType(row);
}

/**
 * The session a card stands by in the feed's order: of several had together,
 * the latest started (`mergeFeedEntries`).
 */
function getAnchor(entry: FeedEntry): SessionFeedItem {
  return getFeedEntryItems(entry).reduce((latest, item) =>
    compareFeedItems(item, latest) < 0 ? item : latest,
  );
}

/** Whether two lists have the same cards at the same places. */
function isSameFeed(entries: FeedEntry[], others: FeedEntry[]) {
  return (
    entries === others ||
    (entries.length === others.length &&
      entries.every(
        (entry, index) =>
          compareFeedItems(getAnchor(entry), getAnchor(others[index])) === 0,
      ))
  );
}

/**
 * The place after the second card is for the friend suggestions
 * (`suggestionsRow`), and an ad never lies right next to those. So one that would
 * goes a card further down. Also while they aren't there: they come when they
 * have been read, and the ad mustn't move for that.
 */
function keepOffSuggestions(cardsAbove: number): number {
  return cardsAbove === CONST.FRIEND_SUGGESTIONS.AFTER_SESSION
    ? cardsAbove + 1
    : cardsAbove;
}

/** How many cards are above the ad now. The session it follows may be gone. */
function getCardsAbove(entries: FeedEntry[], {after}: FeedAdSlot): number {
  const firstBelow = entries.findIndex(
    entry => compareFeedItems(getAnchor(entry), after) > 0,
  );
  return keepOffSuggestions(firstBelow === -1 ? entries.length : firstBelow);
}

/**
 * The feed with its ads. Never one at the top, at the end, right after another
 * or where the friend suggestions go, whatever was deleted around it. Without
 * ads it's the same list.
 */
function placeFeedAds(entries: FeedEntry[], slots: FeedAdSlot[]): FeedRow[] {
  const adsByPlace = new Map<number, FeedAdSlot>();
  slots.forEach(slot => {
    const cardsAbove = getCardsAbove(entries, slot);
    if (
      cardsAbove > 0 &&
      cardsAbove < entries.length &&
      !adsByPlace.has(cardsAbove)
    ) {
      adsByPlace.set(cardsAbove, slot);
    }
  });
  if (adsByPlace.size === 0) {
    return entries;
  }
  return entries.flatMap((entry, index): FeedRow[] => {
    const adSlot = adsByPlace.get(index);
    return adSlot ? [{adSlot}, entry] : [entry];
  });
}

/** The ads that are on the screen or above it. */
function getPassedFeedAds(
  entries: FeedEntry[],
  slots: FeedAdSlot[],
  lastVisibleRow: number,
): FeedAdSlot[] {
  const passedRows = placeFeedAds(entries, slots).slice(0, lastVisibleRow + 1);
  const passed = passedRows.flatMap(row => (isFeedAd(row) ? [row.adSlot] : []));
  return passed.length === slots.length ? slots : passed;
}

/**
 * Puts an ad into every place that hasn't got one, as long as it's below the
 * screen: nothing that somebody is looking at, or has scrolled past, ever moves
 * for an ad. A place they're already past stays empty.
 */
function addFeedAds(
  entries: FeedEntry[],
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
    const cardsAbove = keepOffSuggestions(
      previous
        ? Math.max(
            position,
            getCardsAbove(entries, previous) +
              position -
              (positions.at(index - 1) ?? 0),
          )
        : position,
    );
    const row =
      cardsAbove +
      next.filter(slot => getCardsAbove(entries, slot) < cardsAbove).length;
    const isAtAnEnd = cardsAbove < 1 || cardsAbove >= entries.length;
    const above = entries.at(cardsAbove - 1);
    if (!above || isAtAnEnd || row <= lastVisibleRow) {
      return;
    }
    next = [...next, {index, id, after: getAnchor(above)}];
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
