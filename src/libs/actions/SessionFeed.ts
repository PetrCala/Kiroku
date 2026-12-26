import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import type {
  OpenFriendSessionParams,
  OpenSessionFeedParams,
  OpenSessionsPageParams,
} from '@libs/API/parameters';
import {READ_COMMANDS} from '@libs/API/types';
import {isJoinedSessionsEnabled} from '@libs/JoinedSessionUtils';
import * as SessionHistory from '@libs/SessionHistory';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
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
  // Stamped like every read of the user's own sessions, so an answer an update
  // overtook is not taken for current (`DrinkingSession.ownSessionsReadParams`).
  const parameters: OpenSessionsPageParams = {
    userID,
    limit,
    before,
    updatesAppliedAtRead: SessionHistory.getAppliedUpdateCount(),
  };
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
 * With joined sessions on, those of one evening say so and come together.
 *
 * Read like `fetchSessionsPage`, and `undefined` means the same thing here: the
 * read was discarded offline, and says nothing about where the feed ends.
 */
async function fetchFeedPage(
  before: string | undefined,
  limit: number = CONST.SESSION_FEED_PAGE_SIZE,
): Promise<FeedPage | undefined> {
  const parameters: OpenSessionFeedParams = {
    limit,
    before,
    ...(isJoinedSessionsEnabled() && {joined: true}),
  };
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
 * One session of a friend, for their session page when the feed and the
 * calendar don't have it (docs/session-feed.md, 3).
 *
 * The session comes back as a sidecar for the page to keep, never merged into
 * `cachedDrinkingSessions`: that map holds a contiguous run of each person's
 * sessions, and one old session in it would sit below a gap the calendar can't
 * see.
 *
 * - The session: the friend can be seen and so can this session.
 * - `null`: it can't be seen, or isn't there. The response's own Onyx data
 *   drops any copy of it from `cachedDrinkingSessions`; the caller should
 *   drop the one it holds too.
 * - `undefined`: no answer. The read was discarded offline, failed, or was
 *   refused as malformed. Says nothing about the session, so a copy the caller
 *   already has stays.
 */
async function fetchFriendSession(
  userID: UserID,
  sessionId: DrinkingSessionId,
): Promise<DrinkingSession | null | undefined> {
  const parameters: OpenFriendSessionParams = {userID, sessionId};
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_FRIEND_SESSION,
    parameters,
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
  if (!response || !('session' in response)) {
    return undefined;
  }
  return response.session ?? null;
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

export {
  fetchFeedPage,
  fetchFriendSession,
  fetchSessionsPage,
  markFeedItemsSeen,
};
