import type {SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import {getFeedCardType, getFeedItemKey} from './feedList';

/**
 * The row of friend suggestions among Home's sessions
 * (docs/friend-suggestions.md, 7). It holds nothing, as the people come from
 * `useFriendSuggestions`, and it isn't a session: whatever counts those has to
 * leave it out.
 */
const SUGGESTIONS_ROW = {isSuggestionsRow: true} as const;

type HomeFeedRow = SessionFeedItem | typeof SUGGESTIONS_ROW;

function isSessionRow(row: HomeFeedRow): row is SessionFeedItem {
  return !('isSuggestionsRow' in row);
}

/** Where the suggestions go among so many sessions: after the first few. */
function getSuggestionsIndex(sessionCount: number): number {
  return Math.min(sessionCount, CONST.FRIEND_SUGGESTIONS.AFTER_SESSION);
}

/** Home's rows: the sessions, with the suggestions in their place. */
function withSuggestionsRow(
  items: SessionFeedItem[],
  isShown: boolean,
): HomeFeedRow[] {
  if (!isShown) {
    return items;
  }
  const index = getSuggestionsIndex(items.length);
  return [...items.slice(0, index), SUGGESTIONS_ROW, ...items.slice(index)];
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
  return isSessionRow(row) ? getFeedItemKey(row) : 'friend-suggestions';
}

function getHomeRowType(row: HomeFeedRow): string {
  return isSessionRow(row) ? getFeedCardType(row) : 'friend-suggestions';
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
