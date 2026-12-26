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

/** Home's rows: the sessions, with the suggestions after the first few. */
function withSuggestionsRow(
  items: SessionFeedItem[],
  isShown: boolean,
): HomeFeedRow[] {
  if (!isShown) {
    return items;
  }
  const {AFTER_SESSION} = CONST.FRIEND_SUGGESTIONS;
  return [
    ...items.slice(0, AFTER_SESSION),
    SUGGESTIONS_ROW,
    ...items.slice(AFTER_SESSION),
  ];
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
  isSessionRow,
  SUGGESTIONS_ROW,
  withSuggestionsRow,
};
export type {HomeFeedRow};
