import type {FeedEntry} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import {getFeedRowKey, getFeedRowType, isFeedAd} from './feedAds';
import type {FeedRow} from './feedAds';

/**
 * The row of friend suggestions among Home's sessions
 * (docs/friend-suggestions.md, 7). It holds nothing, as the people come from
 * `useFriendSuggestions`, and it isn't a session: whatever counts those has to
 * leave it out.
 */
const SUGGESTIONS_ROW = {isSuggestionsRow: true} as const;

type HomeFeedRow = FeedRow | typeof SUGGESTIONS_ROW;

function isSuggestionsRow(row: HomeFeedRow): row is typeof SUGGESTIONS_ROW {
  return 'isSuggestionsRow' in row;
}

/** Whether it's a card: one session, or several that were had together. */
function isSessionRow(row: HomeFeedRow): row is FeedEntry {
  return !isSuggestionsRow(row) && !isFeedAd(row);
}

/**
/**
 * Where the suggestions go in the feed: after its first few cards. Sessions had
 * together are one card, however many people were there. An ad of our own
 * among those isn't one of them.
 */
function getSuggestionsIndex(rows: FeedRow[]): number {
  const lastBefore = rows
    .filter(isSessionRow)
    .at(CONST.FRIEND_SUGGESTIONS.AFTER_SESSION - 1);
  return lastBefore ? rows.indexOf(lastBefore) + 1 : rows.length;
}

/** Home's rows: the feed's, with the suggestions in their place. */
function withSuggestionsRow(rows: FeedRow[], isShown: boolean): HomeFeedRow[] {
  if (!isShown) {
    return rows;
  }
  const index = getSuggestionsIndex(rows);
  return [...rows.slice(0, index), SUGGESTIONS_ROW, ...rows.slice(index)];
}

/** The first and the last of some rows. Nothing for none. */
type RowRange = [number, number] | undefined;

function getRowRange(indices: number[]): RowRange {
  return indices.length > 0
    ? [Math.min(...indices), Math.max(...indices)]
    : undefined;
}

function isSameRange(a: RowRange, b: RowRange): boolean {
  return a?.[0] === b?.[0] && a?.[1] === b?.[1];
}

function getHomeRowKey(row: HomeFeedRow): string {
  return isSuggestionsRow(row) ? 'friend-suggestions' : getFeedRowKey(row);
}

function getHomeRowType(row: HomeFeedRow): string {
  return isSuggestionsRow(row) ? 'friend-suggestions' : getFeedRowType(row);
}

export {
  getHomeRowKey,
  getHomeRowType,
  getRowRange,
  getSuggestionsIndex,
  isSameRange,
  isSessionRow,
  isSuggestionsRow,
  SUGGESTIONS_ROW,
  withSuggestionsRow,
};
export type {HomeFeedRow, RowRange};
