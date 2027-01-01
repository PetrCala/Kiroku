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
  DrinkingSessionList,
  FeedItemId,
  FeedPage,
  SessionFeedSeen,
  SessionsPage,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type Response from '@src/types/onyx/Response';

let seenByUser: SessionFeedSeen | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.SESSION_FEED_SEEN,
  callback: value => {
    seenByUser = value;
  },
});

/** One page of somebody else's sessions, and the sessions it brought. */
type FriendSessionsPage = SessionsPage & {
  /** The sessions the page carried, as the server has them now */
  sessions: DrinkingSessionList;
};

/** Ask for one page of `GET /v1/users/:uid/sessions`. */
function readSessionsPage(
  parameters: OpenSessionsPageParams,
): Promise<void | Response> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  return API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_SESSIONS_PAGE,
    parameters,
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
}

/** The sessions an answer merges into a person's map. */
function getCarriedSessions(
  response: Response,
  userID: UserID,
): DrinkingSessionList {
  const carried: DrinkingSessionList = {};
  response.onyxData?.forEach(update => {
    if (update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS) {
      return;
    }
    const sessions = (
      update.value as Record<UserID, DrinkingSessionList | null> | null
    )?.[userID];
    Object.assign(carried, sessions);
  });
  return carried;
}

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
  const response = await readSessionsPage({
    userID,
    limit,
    before,
    updatesAppliedAtRead: SessionHistory.getAppliedUpdateCount(),
  });
  return response?.sessionsPage;
}

/**
 * One page of somebody else's session history, for the list on their profile
 * (docs/session-feed.md, 10): the `limit` newest sessions started strictly
 * before `before`, or their newest ones when `before` is omitted. Read and
 * merged like `fetchSessionsPage`, and `undefined` means the same: no answer,
 * or they can't be read any more, which also takes their sessions off this
 * device.
 *
 * The server leaves out what the viewer may not see, so a page can come with
 * fewer sessions than asked for, or none, and still not be the last one. The
 * answer hands on the sessions it brought. The map they're merged into can't
 * stand in for them: it also holds what earlier reads left, and a merge takes
 * nothing out, neither a caption or a photo that's gone from a session nor a
 * session that its owner has deleted or made private since. Such a session
 * goes with the read of their calendar's window (`GoneSessions`), or when the
 * user opens it and the server refuses it (`fetchFriendSession`).
 *
 * Not stamped with `updatesAppliedAtRead`: that marks a read of the user's own
 * sessions.
 */
async function fetchFriendSessionsPage(
  userID: UserID,
  before: number | undefined,
  limit: number = CONST.SESSION_FEED_PAGE_SIZE,
): Promise<FriendSessionsPage | undefined> {
  const response = await readSessionsPage({userID, limit, before});
  // Without its data the answer was never applied, and its sessions aren't
  // there to show.
  if (!response?.sessionsPage || !response.onyxData) {
    return undefined;
  }
  return {
    ...response.sessionsPage,
    sessions: getCarriedSessions(response, userID),
  };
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

export type {FriendSessionsPage};
export {
  fetchFeedPage,
  fetchFriendSession,
  fetchFriendSessionsPage,
  fetchSessionsPage,
  markFeedItemsSeen,
};
