import {getFeedEntryKey} from '@libs/SessionFeed';
import type {FeedEntry} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import {getFeedEntryType} from './feedList';

/**
 * The row of friend suggestions among Home's sessions
 * (docs/friend-suggestions.md, 7). It holds nothing, as the people come from
 * `useFriendSuggestions`, and it isn't a session: whatever counts those has to
 * leave it out.
 */
const SUGGESTIONS_ROW = {isSuggestionsRow: true} as const;

type HomeFeedRow = FeedEntry | typeof SUGGESTIONS_ROW;

/** Whether it's a card: one session, or several that were had together. */
function isSessionRow(row: HomeFeedRow): row is FeedEntry {
  return !('isSuggestionsRow' in row);
}

/**
 * Where the suggestions go among so many cards: after the first few. Sessions
 * had together are one card, however many people were there.
 */
function getSuggestionsIndex(cardCount: number): number {
  return Math.min(cardCount, CONST.FRIEND_SUGGESTIONS.AFTER_SESSION);
}

/** Home's rows: the feed's cards, with the suggestions in their place. */
function withSuggestionsRow(
  entries: FeedEntry[],
  isShown: boolean,
): HomeFeedRow[] {
  if (!isShown) {
    return entries;
  }
  const index = getSuggestionsIndex(entries.length);
  return [...entries.slice(0, index), SUGGESTIONS_ROW, ...entries.slice(index)];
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
  return isSessionRow(row) ? getFeedEntryKey(row) : 'friend-suggestions';
}

function getHomeRowType(row: HomeFeedRow): string {
  return isSessionRow(row) ? getFeedEntryType(row) : 'friend-suggestions';
}

export {
  getHomeRowKey,
  getHomeRowType,
  getRowRange,
  getSuggestionsIndex,
  isSameRange,
  isSessionRow,
  SUGGESTIONS_ROW,
  withSuggestionsRow,
};
export type {HomeFeedRow, RowRange};
