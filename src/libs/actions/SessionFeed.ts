import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import type {
  OpenSessionFeedParams,
  OpenSessionsPageParams,
} from '@libs/API/parameters';
import {READ_COMMANDS} from '@libs/API/types';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  FeedItemId,
  FeedPage,
  SessionFeedSeen,
  SessionsPage,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

let seenByUser: SessionFeedSeen | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.SESSION_FEED_SEEN,
  callback: value => {
    seenByUser = value;
  },
});

/**
 * One page of a user's session history for the Home feed (RFC §10): the
 * `limit` newest sessions started strictly before `before`, or the newest
 * ones when `before` is omitted.
 *
 * A read, so it goes through `makeRequestWithSideEffects`: the sessions ride
 * in as an Onyx merge under `cachedDrinkingSessions[userID]` (the same map the
 * app-open snapshot and the calendar's month windows fill), and the pagination
 * state comes back as a `sessionsPage` sidecar for the caller to keep. While
 * offline the read is discarded rather than queued, and this resolves with
 * `undefined`, so the caller must not mark the history as finished on it.
 */
async function fetchSessionsPage(
  userID: UserID,
  before: number | undefined,
  limit: number = CONST.SESSION_FEED_PAGE_SIZE,
): Promise<SessionsPage | undefined> {
  const parameters: OpenSessionsPageParams = {userID, limit, before};
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_SESSIONS_PAGE,
    parameters,
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
  return response?.sessionsPage;
}

/**
 * One page of friends' sessions (docs/session-feed.md, 4.1). Without `before`
 * it's the newest page, which REPLACES `sessionFeed`: that's what takes a
 * session off this device once its owner makes it private. Later pages merge.
 *
 * Read like `fetchSessionsPage`, and `undefined` means the same thing here: the
 * read was discarded offline, and says nothing about where the feed ends.
 */
async function fetchFeedPage(
  before: string | undefined,
  limit: number = CONST.SESSION_FEED_PAGE_SIZE,
): Promise<FeedPage | undefined> {
  const parameters: OpenSessionFeedParams = {limit, before};
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_SESSION_FEED,
    parameters,
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
  return response?.feedPage;
}

/**
 * Remember that these friends' sessions have been on the user's screen. Stays
 * on the device. Past `SESSION_FEED_SEEN_LIMIT` the ones seen longest ago are
 * forgotten; they're far below the first page by then, which is all the "new"
 * count looks at.
 *
 * Called with no items it still starts the record, so that an empty feed counts
 * as a feed that's been looked at.
 */
function markFeedItemsSeen(
  userID: UserID,
  itemIds: FeedItemId[],
  now: number = Date.now(),
): void {
  const seen = seenByUser?.[userID];
  const fresh = itemIds.filter(id => seen?.[id] === undefined);
  if (seen && fresh.length === 0) {
    return;
  }

  const changes: Record<FeedItemId, number | null> = {};
  fresh.forEach(id => {
    changes[id] = now;
  });
  const known = Object.entries(seen ?? {});
  const excess = known.length + fresh.length - CONST.SESSION_FEED_SEEN_LIMIT;
  if (excess > 0) {
    known
      .sort(([, a], [, b]) => a - b)
      .slice(0, excess)
      .forEach(([id]) => {
        changes[id] = null;
      });
  }
  Onyx.merge(ONYXKEYS.SESSION_FEED_SEEN, {[userID]: changes});
}

export {fetchFeedPage, fetchSessionsPage, markFeedItemsSeen};
