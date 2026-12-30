import type {RequestType} from '@src/types/onyx/Request';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS,
  WRITE_COMMANDS,
} from './types';
import type {
  ReadCommand,
  SideEffectRequestCommand,
  WriteCommand,
} from './types';

/**
 * kiroku-api is a per-route REST surface (e.g. `GET /v1/app/open`,
 * `POST /v1/friends/request`), unlike the legacy Expensify-style single endpoint
 * (`{root}api/{Command}`). This map translates a command name to its
 * `{method, path}` on kiroku-api. The map covers every declared command, so a
 * command added without a route fails to typecheck. The legacy endpoint is gone.
 */
type KirokuRoute = {
  /** HTTP method to use against kiroku-api. */
  method: RequestType;
  /** Path under the kiroku-api root, including the `/v1` prefix. */
  path: string;
  /** Optional builder for a GET route's query params, derived from request data. */
  toQuery?: (data: Record<string, unknown>) => Record<string, string | number>;
  /**
   * Optional builder for a path with URL params (e.g. `/v1/feedback/:id/remove`),
   * derived from request data. Overrides `path` when present.
   */
  toPath?: (data: Record<string, unknown>) => string;
  /**
   * When `false`, this is a public route: `kirokuXhr` does not require a Firebase
   * ID token and skips the `Bearer` header when none is available (it still
   * attaches one opportunistically if the caller happens to be signed in).
   * Omitted/`true` means the route is authenticated, like every other route.
   */
  requiresAuth?: boolean;
};

type ApiCommand = WriteCommand | ReadCommand | SideEffectRequestCommand;

/**
 * The sessions snapshot floor both bootstrap routes carry: the server windows
 * `cachedDrinkingSessions[uid]` to sessions started at or after it (plus the
 * live one). Absent or non-positive means the whole history, which is what a
 * client before the feed asked for.
 */
function sessionsFromQuery(
  data: Record<string, unknown>,
): Record<string, number> {
  if (typeof data.sessionsFrom === 'number' && data.sessionsFrom > 0) {
    return {sessionsFrom: Math.floor(data.sessionsFrom)};
  }
  return {};
}

/** A path under one group: `/v1/groups/:id` and whatever follows it. */
function toGroupPath(suffix = '') {
  return (data: Record<string, unknown>): string =>
    `/v1/groups/${encodeURIComponent(String(data.groupID))}${suffix}`;
}

/** A feed's page: how many sessions, and the cursor it was handed. */
function feedPageQuery(
  data: Record<string, unknown>,
): Record<string, string | number> {
  const query: Record<string, string | number> = {limit: Number(data.limit)};
  if (typeof data.before === 'string') {
    query.before = data.before;
  }
  return query;
}

/** A path under one link: `/v1/joined-sessions/:id` and whatever follows it. */
function toJoinedSessionPath(suffix = '') {
  return (data: Record<string, unknown>): string =>
    `/v1/joined-sessions/${encodeURIComponent(String(data.joinedId))}${suffix}`;
}

/**
 * Asks for joined sessions as well, on a route that serves an app without them
 * too. Nothing when the request doesn't, so that its answer stays what it was.
 */
function joinedQuery(data: Record<string, unknown>): Record<string, number> {
  return data.joined === true ? {joined: 1} : {};
}

const KIROKU_ROUTES: Record<ApiCommand, KirokuRoute> = {
  [WRITE_COMMANDS.OPEN_APP]: {
    method: 'get',
    path: '/v1/app/open',
    toQuery: sessionsFromQuery,
  },
  // Public signup gate: queried BEFORE a Firebase account/ID token exists, so it
  // must run without authentication. See `actions/User.signUp`.
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_MIN_VERSION]: {
    method: 'get',
    path: '/v1/app/min-version',
    requiresAuth: false,
  },
  // Reconnect catch-up. With `updateIDFrom` (the client's last applied update)
  // the server replays just the missed updates from its update log when the
  // gap is small, and answers with the full OpenApp payload otherwise. Without
  // it, this is a full re-hydration like OpenApp.
  [WRITE_COMMANDS.RECONNECT_APP]: {
    method: 'get',
    path: '/v1/app/open',
    toQuery: data => {
      const query: Record<string, number> = sessionsFromQuery(data);
      if (typeof data.updateIDFrom === 'number' && data.updateIDFrom > 0) {
        query.updateIDFrom = data.updateIDFrom;
      }
      return query;
    },
  },
  // Friend drinking sessions, windowed by start_time and privacy-enforced
  // server-side (friends + visibility). Denied reads return 200 with an
  // eviction patch (cachedDrinkingSessions[uid] -> null), see Kiroku #786.
  [READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS]: {
    method: 'get',
    path: '/v1/users/:uid/sessions',
    toPath: data =>
      `/v1/users/${encodeURIComponent(String(data.userID))}/sessions`,
    // `before` is sent whenever it is given: an own read's upper bound must
    // never be dropped into an unbounded read (the server answers 400 for 0).
    toQuery: data => {
      const query: Record<string, number> = {from: Number(data.from ?? 0)};
      if (typeof data.before === 'number') {
        query.before = data.before;
      }
      return query;
    },
  },
  // One page of a user's own history, for the session feed: the same
  // privacy-enforced route in its paged shape. `limit` switches the server to newest-first paging and the response
  // carries a `sessionsPage {nextCursor, count}` sidecar (read straight off the
  // response, like `searchResults`); `before` is the previous page's cursor.
  [READ_COMMANDS.OPEN_SESSIONS_PAGE]: {
    method: 'get',
    path: '/v1/users/:uid/sessions',
    toPath: data =>
      `/v1/users/${encodeURIComponent(String(data.userID))}/sessions`,
    toQuery: data => {
      const query: Record<string, number> = {limit: Number(data.limit)};
      if (typeof data.before === 'number' && data.before > 0) {
        query.before = data.before;
      }
      return query;
    },
  },
  // One page of friends' sessions for the feed (docs/session-feed.md, 4.1). The
  // first page replaces `sessionFeed` and later ones merge into it; the
  // `feedPage {nextCursor}` sidecar is read straight off the response.
  [READ_COMMANDS.OPEN_SESSION_FEED]: {
    method: 'get',
    path: '/v1/feed',
    toQuery: data => ({...feedPageQuery(data), ...joinedQuery(data)}),
  },
  // One session of a friend (or the caller's own) for its session page, when
  // neither the feed nor the calendar has it. The session comes back as a
  // `session` sidecar, never merged into `cachedDrinkingSessions`, which holds a
  // contiguous run per person (docs/session-feed.md, 4.2). `session: null`
  // means it can't be seen, and comes with a merge that drops any copy of it.
  [READ_COMMANDS.OPEN_FRIEND_SESSION]: {
    method: 'get',
    path: '/v1/users/:uid/sessions/:sessionId',
    toPath: data =>
      `/v1/users/${encodeURIComponent(String(data.userID))}/sessions/${encodeURIComponent(String(data.sessionId))}`,
  },
  // One page of the notification list (docs/notifications.md, 4.2). The newest
  // page replaces `notifications` and an older one merges into it, its
  // `next_cursor` included.
  [READ_COMMANDS.OPEN_NOTIFICATIONS]: {
    method: 'get',
    path: '/v1/notifications',
    toQuery: data => {
      const query: Record<string, string | number> = {
        limit: Number(data.limit),
      };
      if (typeof data.before === 'string') {
        query.before = data.before;
      }
      return query;
    },
  },
  // Public profile read (profile + public_data + public is_supporter flag). Any
  // authenticated user may read it (mirrors the rules' `users/$uid/profile`).
  [READ_COMMANDS.OPEN_PUBLIC_PROFILE_PAGE]: {
    method: 'get',
    path: '/v1/users/:uid/profile',
    toPath: data =>
      `/v1/users/${encodeURIComponent(String(data.userID))}/profile`,
  },
  // Friend rendering preferences (units/colors), privacy-enforced server-side
  // (friends + visibility). Denied reads evict userDataList[uid].preferences.
  [READ_COMMANDS.OPEN_FRIEND_PREFERENCES]: {
    method: 'get',
    path: '/v1/users/:uid/preferences',
    toPath: data =>
      `/v1/users/${encodeURIComponent(String(data.userID))}/preferences`,
  },
  // Friend presence + latest session, privacy-enforced (friends + visibility).
  // Denied reads evict userDataList[uid].user_status.
  [READ_COMMANDS.OPEN_FRIEND_STATUS]: {
    method: 'get',
    path: '/v1/users/:uid/status',
    toPath: data =>
      `/v1/users/${encodeURIComponent(String(data.userID))}/status`,
  },
  // Batched cross-user read: one request for up to 100 uids (callers chunk
  // above that), replacing the per-uid profile/status fan-out that tripped the
  // per-uid rate limiter. `fields` selects the projections (`profile` is public;
  // `status` is privacy-gated and simply absent for a denied/hidden user). The
  // server merges `userDataList[uid].{profile,user_status,...}` per uid, same as
  // the single-user reads. `uids` is comma-joined here and percent-encoded by
  // the HTTP layer (matches the SEARCH_USERS style — no pre-encoding).
  [READ_COMMANDS.GET_USERS_BATCH]: {
    method: 'get',
    path: '/v1/users/batch',
    toQuery: data => ({
      uids: Array.isArray(data.userIDs) ? data.userIDs.join(',') : '',
      fields: typeof data.fields === 'string' ? data.fields : 'profile,status',
    }),
  },
  // A user's friends list (public, like the profile read). Backs ProfileScreen's
  // friend / common-friend counts; merged into userDataList[uid].friends.
  [READ_COMMANDS.OPEN_FRIEND_LIST]: {
    method: 'get',
    path: '/v1/users/:uid/friends',
    toPath: data =>
      `/v1/users/${encodeURIComponent(String(data.userID))}/friends`,
  },
  // Who the user may know (docs/friend-suggestions.md, 7). Replaces
  // `friendSuggestions` and brings the people's public profiles along.
  [READ_COMMANDS.OPEN_FRIEND_SUGGESTIONS]: {
    method: 'get',
    path: '/v1/friends/suggestions',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES]: {
    method: 'get',
    path: '/v1/updates',
    toQuery: data => ({
      from: Number(data.updateIDFrom ?? 0),
      to: Number(data.updateIDTo ?? 0),
    }),
  },
  // Friend prefix search. The server tokenizes `q` and prefix-matches the
  // `nickname_to_id` index; matches ride back in the response's `searchResults`.
  [READ_COMMANDS.SEARCH_USERS]: {
    method: 'get',
    path: '/v1/users/search',
    toQuery: data => ({q: typeof data.q === 'string' ? data.q : ''}),
  },
  [WRITE_COMMANDS.PROVISION_USER]: {
    method: 'post',
    path: '/v1/provisioning',
  },
  [WRITE_COMMANDS.CLOSE_ACCOUNT]: {
    method: 'post',
    path: '/v1/account/close',
  },
  // Push device registry. Register on sign-in, app start, and FCM token
  // refresh; unregister on sign-out (see actions/PushNotification).
  [WRITE_COMMANDS.REGISTER_PUSH_DEVICE]: {
    method: 'post',
    path: '/v1/notifications/devices',
  },
  [WRITE_COMMANDS.UNREGISTER_PUSH_DEVICE]: {
    method: 'delete',
    path: '/v1/notifications/devices/:deviceID',
    toPath: data =>
      `/v1/notifications/devices/${encodeURIComponent(String(data.deviceID))}`,
  },
  // The notification list was opened. The server keeps the later of the stored
  // time and this one, so an older request can't move it back.
  [SIDE_EFFECT_REQUEST_COMMANDS.MARK_NOTIFICATIONS_SEEN]: {
    method: 'post',
    path: '/v1/notifications/seen',
  },
  // The iOS Live Activity this device is currently showing (Sessions v2 W4).
  // Keyed by session so the server can target a specific activity; nothing
  // sends updates to it yet (that is W6c, for shared sessions).
  [WRITE_COMMANDS.REGISTER_LIVE_ACTIVITY]: {
    method: 'post',
    path: '/v1/notifications/devices/:deviceID/live-activity',
    toPath: data =>
      `/v1/notifications/devices/${encodeURIComponent(String(data.deviceID))}/live-activity`,
  },
  [WRITE_COMMANDS.UNREGISTER_LIVE_ACTIVITY]: {
    method: 'delete',
    path: '/v1/notifications/devices/:deviceID/live-activity',
    toPath: data =>
      `/v1/notifications/devices/${encodeURIComponent(String(data.deviceID))}/live-activity`,
  },
  [WRITE_COMMANDS.SEND_FRIEND_REQUEST]: {
    method: 'post',
    path: '/v1/friends/request',
  },
  // Personal invite links. The caller's own code comes back as
  // `merge userDataList { [uid]: { invite_code } }` in onyxData.
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_INVITE_CODE]: {
    method: 'get',
    path: '/v1/friends/invite',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.RESET_INVITE_CODE]: {
    method: 'post',
    path: '/v1/friends/invite/reset',
  },
  // Public preview of an invite link's owner (`invitePreview` sidecar). Used
  // signed out too (web visitors, native before sign-in), so it runs without a
  // token. The server answers it before its auth gate, so it never returns the
  // 401 that would trigger the revoked-token sign-out for a signed-in caller.
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_INVITE_PREVIEW]: {
    method: 'get',
    path: '/v1/friends/invite/:code',
    toPath: data =>
      `/v1/friends/invite/${encodeURIComponent(String(data.code))}`,
    requiresAuth: false,
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.REDEEM_INVITE]: {
    method: 'post',
    path: '/v1/friends/invite/:code/redeem',
    toPath: data =>
      `/v1/friends/invite/${encodeURIComponent(String(data.code))}/redeem`,
  },
  // Shared sessions (Sessions v2 W6a, RFC §7), kiroku-api `/v1/shared-sessions`.
  // The whole shared session for one of its members, merged into
  // `sharedSessions_<sessionId>`. A 404 for anyone who is not an active member.
  [READ_COMMANDS.OPEN_SHARED_SESSION]: {
    method: 'get',
    path: '/v1/shared-sessions/:sessionId',
    toPath: data =>
      `/v1/shared-sessions/${encodeURIComponent(String(data.sessionId))}`,
  },
  // Public preview of the live session behind a join code (`sessionPreview`
  // sidecar). Runs without a token because web visitors and native users who
  // have not signed in yet open join links too; the server answers it before
  // its auth gate, like the invite preview above. One 404 for every dead code.
  // Asked for joined sessions too, the code of one answers with a
  // `joinedPreview` sidecar instead.
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_SHARED_SESSION_PREVIEW]: {
    method: 'get',
    path: '/v1/shared-sessions/join/:code',
    toPath: data =>
      `/v1/shared-sessions/join/${encodeURIComponent(String(data.code))}`,
    toQuery: joinedQuery,
    requiresAuth: false,
  },
  // Join by code. The new session id rides in the `sessionId` sidecar, and the
  // answer's onyxData holds the whole session and the joiner's projection.
  [SIDE_EFFECT_REQUEST_COMMANDS.JOIN_SHARED_SESSION]: {
    method: 'post',
    path: '/v1/shared-sessions/join',
  },
  // The session's join code (`joinCode` sidecar), created on first use. For a
  // solo session this is the moment it becomes shared.
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_SESSION_JOIN_CODE]: {
    method: 'post',
    path: '/v1/shared-sessions/:sessionId/join-code',
    toPath: data =>
      `/v1/shared-sessions/${encodeURIComponent(String(data.sessionId))}/join-code`,
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.RESET_SESSION_JOIN_CODE]: {
    method: 'post',
    path: '/v1/shared-sessions/:sessionId/join-code/reset',
    toPath: data =>
      `/v1/shared-sessions/${encodeURIComponent(String(data.sessionId))}/join-code/reset`,
  },
  // Invite friends (`invites` sidecar, one outcome per person named).
  [SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_SHARED_SESSION]: {
    method: 'post',
    path: '/v1/shared-sessions/:sessionId/invite',
    toPath: data =>
      `/v1/shared-sessions/${encodeURIComponent(String(data.sessionId))}/invite`,
  },
  // Accept or decline the caller's pending invite. Accepting answers like a
  // join (`sessionId` sidecar).
  [SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_SHARED_SESSION_INVITE]: {
    method: 'post',
    path: '/v1/shared-sessions/:sessionId/invite/respond',
    toPath: data =>
      `/v1/shared-sessions/${encodeURIComponent(String(data.sessionId))}/invite/respond`,
  },
  // Nearby friends (docs/nearby-join.md, 4). Named in `privateCommands`, which
  // keeps what they send and what they answer out of the logs.
  [WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS]: {
    method: 'post',
    path: '/v1/nearby/settings',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING]: {
    method: 'post',
    path: '/v1/nearby/ping',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_NEARBY_MATCHES]: {
    method: 'get',
    path: '/v1/nearby/matches',
    toQuery: data => ({deviceId: String(data.deviceId)}),
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.DISMISS_NEARBY_MATCH]: {
    method: 'post',
    path: '/v1/nearby/dismiss',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.ASK_NEARBY_FRIEND]: {
    method: 'post',
    path: '/v1/nearby/ask',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.CLEAR_NEARBY]: {
    method: 'post',
    path: '/v1/nearby/clear',
  },
  // Joined sessions (docs/joined-sessions.md), kiroku-api
  // `/v1/joined-sessions`. One 404 for everything the caller may not know about.
  //
  // The link as its members get it: replaces `joinedSessions_<id>`.
  [READ_COMMANDS.OPEN_JOINED_SESSION]: {
    method: 'get',
    path: '/v1/joined-sessions/:joinedId',
    toPath: toJoinedSessionPath(),
  },
  // The sessions in it the caller may see, a member or not: replaces
  // `joinedEntries_<id>`.
  [READ_COMMANDS.OPEN_JOINED_ENTRIES]: {
    method: 'get',
    path: '/v1/joined-sessions/:joinedId/entries',
    toPath: toJoinedSessionPath('/entries'),
  },
  // The code of the link the caller's session is in, making both on first use
  // (`joinedId` and `joinCode` sidecars).
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_JOINED_SESSION_CODE]: {
    method: 'post',
    path: '/v1/joined-sessions/code',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.RESET_JOINED_SESSION_CODE]: {
    method: 'post',
    path: '/v1/joined-sessions/code/reset',
  },
  // Invite friends (`joinedId` and `invites` sidecars).
  [SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_JOINED_SESSION]: {
    method: 'post',
    path: '/v1/joined-sessions/invite',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.CANCEL_JOINED_INVITE]: {
    method: 'post',
    path: '/v1/joined-sessions/:joinedId/invite/cancel',
    toPath: toJoinedSessionPath('/invite/cancel'),
  },
  // Join by code, and answer an invite. The `sessionId` sidecar is the caller's
  // own session that is in the link now.
  [SIDE_EFFECT_REQUEST_COMMANDS.JOIN_JOINED_SESSION]: {
    method: 'post',
    path: '/v1/joined-sessions/join',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_JOINED_INVITE]: {
    method: 'post',
    path: '/v1/joined-sessions/:joinedId/invite/respond',
    toPath: toJoinedSessionPath('/invite/respond'),
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.LEAVE_JOINED_SESSION]: {
    method: 'post',
    path: '/v1/joined-sessions/leave',
  },
  // Groups (docs/groups.md, 8.3), kiroku-api `/v1/groups`. One 404 for
  // everything the caller may not know about.
  //
  // The user's groups and invites: replaces `groupList`. Only a build with
  // groups on calls it, which is how the server knows whom to notify.
  [READ_COMMANDS.OPEN_GROUP_LIST]: {
    method: 'get',
    path: '/v1/groups',
  },
  // One group with its people: replaces `groups_<id>`.
  [READ_COMMANDS.OPEN_GROUP]: {
    method: 'get',
    path: '/v1/groups/:id',
    toPath: toGroupPath(),
  },
  // The comparison, for a member who takes part in it: replaces
  // `groupMonths_<id>`. A 409 `not_sharing` for one who doesn't.
  [READ_COMMANDS.OPEN_GROUP_MONTHS]: {
    method: 'get',
    path: '/v1/groups/:id/month',
    toPath: toGroupPath('/month'),
  },
  // Like `GET /v1/feed`, over the members who are the caller's friends, into
  // `groupFeed_<id>`.
  [READ_COMMANDS.OPEN_GROUP_FEED]: {
    method: 'get',
    path: '/v1/groups/:id/feed',
    toPath: toGroupPath('/feed'),
    toQuery: feedPageQuery,
  },
  // Making, joining and accepting answer with the group, the changed list and
  // the `groupId` sidecar.
  [SIDE_EFFECT_REQUEST_COMMANDS.CREATE_GROUP]: {
    method: 'post',
    path: '/v1/groups',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.UPDATE_GROUP]: {
    method: 'post',
    path: '/v1/groups/:id/update',
    toPath: toGroupPath('/update'),
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.DELETE_GROUP]: {
    method: 'post',
    path: '/v1/groups/:id/delete',
    toPath: toGroupPath('/delete'),
  },
  // The link's code (`groupCode` sidecar), made on first use.
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE]: {
    method: 'get',
    path: '/v1/groups/:id/code',
    toPath: toGroupPath('/code'),
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.RESET_GROUP_CODE]: {
    method: 'post',
    path: '/v1/groups/:id/code/reset',
    toPath: toGroupPath('/code/reset'),
  },
  // Invite friends (`groupInvites` sidecar, one outcome per person named).
  [SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_GROUP]: {
    method: 'post',
    path: '/v1/groups/:id/invites',
    toPath: toGroupPath('/invites'),
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.WITHDRAW_GROUP_INVITE]: {
    method: 'post',
    path: '/v1/groups/:id/invites/withdraw',
    toPath: toGroupPath('/invites/withdraw'),
  },
  // What the invited person sees before answering (`groupPreview` sidecar).
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_INVITE_PREVIEW]: {
    method: 'get',
    path: '/v1/groups/:id/invite',
    toPath: toGroupPath('/invite'),
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_GROUP_INVITE]: {
    method: 'post',
    path: '/v1/groups/:id/invites/respond',
    toPath: toGroupPath('/invites/respond'),
  },
  // The name and the picture behind a link, for anybody. Runs without a token,
  // like a session's join preview.
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE_PREVIEW]: {
    method: 'get',
    path: '/v1/groups/code/:code',
    toPath: data => `/v1/groups/code/${encodeURIComponent(String(data.code))}`,
    requiresAuth: false,
  },
  // The same for somebody signed in, with how many are in it and which of them
  // are their friends.
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_JOIN_PREVIEW]: {
    method: 'get',
    path: '/v1/groups/code/:code/preview',
    toPath: data =>
      `/v1/groups/code/${encodeURIComponent(String(data.code))}/preview`,
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.JOIN_GROUP]: {
    method: 'post',
    path: '/v1/groups/join',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.LEAVE_GROUP]: {
    method: 'post',
    path: '/v1/groups/:id/leave',
    toPath: toGroupPath('/leave'),
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.REMOVE_GROUP_MEMBER]: {
    method: 'post',
    path: '/v1/groups/:id/members/remove',
    toPath: toGroupPath('/members/remove'),
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_ROLE]: {
    method: 'post',
    path: '/v1/groups/:id/members/role',
    toPath: toGroupPath('/members/role'),
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_COMPARE]: {
    method: 'post',
    path: '/v1/groups/:id/compare',
    toPath: toGroupPath('/compare'),
  },
  // Shows the caller's own live session on the group's page, and shares it if
  // it wasn't shared yet.
  [SIDE_EFFECT_REQUEST_COMMANDS.ADD_GROUP_SESSION]: {
    method: 'post',
    path: '/v1/groups/:id/sessions',
    toPath: toGroupPath('/sessions'),
  },
  // The join code of a session on the group's page (`joinCode` sidecar), read
  // when somebody taps Join.
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_SESSION_CODE]: {
    method: 'get',
    path: '/v1/groups/:id/sessions/:sessionId/code',
    toPath: data =>
      `${toGroupPath('/sessions')(data)}/${encodeURIComponent(String(data.sessionID))}/code`,
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.REPORT_GROUP]: {
    method: 'post',
    path: '/v1/groups/:id/report',
    toPath: toGroupPath('/report'),
  },
  [WRITE_COMMANDS.ACCEPT_FRIEND_REQUEST]: {
    method: 'post',
    path: '/v1/friends/accept',
  },
  [WRITE_COMMANDS.DELETE_FRIEND_REQUEST]: {
    method: 'post',
    path: '/v1/friends/delete-request',
  },
  [WRITE_COMMANDS.UNFRIEND]: {
    method: 'post',
    path: '/v1/friends/remove',
  },
  // "Don't suggest this person", for good.
  [WRITE_COMMANDS.DISMISS_FRIEND_SUGGESTION]: {
    method: 'post',
    path: '/v1/friends/suggestions/dismiss',
  },
  // "Hide for 30 days". The server sets the end.
  [WRITE_COMMANDS.SNOOZE_FRIEND_SUGGESTIONS]: {
    method: 'post',
    path: '/v1/friends/suggestions/snooze',
  },
  // "Show me friend suggestions". On also ends a snooze.
  [WRITE_COMMANDS.SET_FRIEND_SUGGESTIONS_ENABLED]: {
    method: 'post',
    path: '/v1/friends/suggestions/enabled',
  },
  [WRITE_COMMANDS.BLOCK_USER]: {
    method: 'post',
    path: '/v1/friends/block',
  },
  [WRITE_COMMANDS.UNBLOCK_USER]: {
    method: 'post',
    path: '/v1/friends/unblock',
  },
  [WRITE_COMMANDS.REPORT_USER]: {
    method: 'post',
    path: '/v1/reports',
  },
  [WRITE_COMMANDS.UPDATE_SESSION]: {
    method: 'post',
    path: '/v1/sessions/update',
  },
  [WRITE_COMMANDS.DELETE_SESSION]: {
    method: 'post',
    path: '/v1/sessions/delete',
  },
  // Session ops (Sessions v2). The op id doubles as the Idempotency-Key.
  [WRITE_COMMANDS.SESSION_OP]: {
    method: 'post',
    path: '/v1/sessions/ops',
  },
  [WRITE_COMMANDS.UPDATE_PREFERENCES]: {
    method: 'post',
    path: '/v1/preferences',
  },
  // Timezone lives under `users/$uid` but is written through the same
  // preferences endpoint (it handles a `timezone` object in the body).
  [WRITE_COMMANDS.UPDATE_AUTOMATIC_TIMEZONE]: {
    method: 'post',
    path: '/v1/preferences',
  },
  [WRITE_COMMANDS.UPDATE_SELECTED_TIMEZONE]: {
    method: 'post',
    path: '/v1/preferences',
  },
  [WRITE_COMMANDS.CAPTURE_SESSION_LOCATION]: {
    method: 'post',
    path: '/v1/session-locations/capture',
  },
  [WRITE_COMMANDS.PURGE_SESSION_LOCATIONS]: {
    method: 'post',
    path: '/v1/session-locations/purge',
  },
  [WRITE_COMMANDS.SET_HIDE_FROM_ALL_FRIENDS]: {
    method: 'post',
    path: '/v1/privacy/hide-from-all',
  },
  [WRITE_COMMANDS.SET_FRIEND_DATA_HIDDEN]: {
    method: 'post',
    path: '/v1/privacy/friend',
  },
  // "Suggest me to friends of my friends", the other way round.
  [WRITE_COMMANDS.SET_HIDE_FROM_SUGGESTIONS]: {
    method: 'post',
    path: '/v1/privacy/suggestions',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_FEEDBACK_LIST]: {
    method: 'get',
    path: '/v1/feedback',
  },
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_BUG_LIST]: {
    method: 'get',
    path: '/v1/feedback/bug',
  },
  [WRITE_COMMANDS.SUBMIT_FEEDBACK]: {
    method: 'post',
    path: '/v1/feedback',
  },
  [WRITE_COMMANDS.REPORT_BUG]: {
    method: 'post',
    path: '/v1/feedback/bug',
  },
  [WRITE_COMMANDS.REMOVE_FEEDBACK]: {
    method: 'post',
    path: '/v1/feedback/:feedbackId/remove',
    toPath: data =>
      `/v1/feedback/${encodeURIComponent(String(data.feedbackId))}/remove`,
  },
  [WRITE_COMMANDS.REMOVE_BUG]: {
    method: 'post',
    path: '/v1/feedback/bug/:bugId/remove',
    toPath: data =>
      `/v1/feedback/bug/${encodeURIComponent(String(data.bugId))}/remove`,
  },
  [WRITE_COMMANDS.UPDATE_DISPLAY_NAME]: {
    method: 'post',
    path: '/v1/profile/display-name',
  },
  [WRITE_COMMANDS.SET_USERNAME]: {
    method: 'post',
    path: '/v1/profile/username',
  },
  [WRITE_COMMANDS.UPDATE_LEGAL_NAME]: {
    method: 'post',
    path: '/v1/profile/name',
  },
  // Mint a presigned bucket PUT URL for a direct-to-storage image upload
  // (avatar now; session images later). Returns `{uploadUrl, objectPath}`.
  // See Kiroku #1059.
  [READ_COMMANDS.GET_IMAGE_UPLOAD_URL]: {
    method: 'post',
    path: '/v1/images/upload-url',
  },
  // Validate + moderate the uploaded object, then apply its access policy and
  // persist it. For `kind: 'avatar'`: public-read + a `profile.photo_url` merge
  // in the response's onyxData. For `kind: 'session'`: the object stays private
  // and the photo is persisted onto the session, whose merge rides back in the
  // response. Supersedes the old client-trusted `UPDATE_PROFILE_PHOTO`
  // (`/v1/profile/photo`), closing that integrity gap.
  [WRITE_COMMANDS.FINALIZE_IMAGE]: {
    method: 'post',
    path: '/v1/images/finalize',
  },
  // Remove one session photo: the stored object and its record. Owner only.
  [WRITE_COMMANDS.DELETE_SESSION_PHOTO]: {
    method: 'post',
    path: '/v1/images/session-photo/delete',
  },
  // Short-lived signed READ urls for a session's photos. Session images are
  // private objects (unlike avatars, which are public-read), so this is the
  // only way to display one. `userID` is omitted for the user's own session.
  [READ_COMMANDS.GET_SESSION_PHOTOS]: {
    method: 'get',
    path: '/v1/images/session-photos',
    toQuery: data => {
      const query: Record<string, string> = {
        sessionId: String(data.sessionId),
      };
      if (typeof data.userID === 'string' && data.userID !== '') {
        query.uid = data.userID;
      }
      return query;
    },
  },
  [WRITE_COMMANDS.SYNC_USER_STATUS]: {
    method: 'post',
    path: '/v1/status/sync',
  },
  [WRITE_COMMANDS.ACCEPT_TERMS]: {
    method: 'post',
    path: '/v1/onboarding/accept-terms',
  },
  [WRITE_COMMANDS.COMPLETE_ONBOARDING]: {
    method: 'post',
    path: '/v1/onboarding/complete',
  },
  [WRITE_COMMANDS.SET_ONBOARDING_LAST_VISITED_PATH]: {
    method: 'post',
    path: '/v1/onboarding/last-visited-path',
  },
};

/**
 * kiroku-api paths that are reached by a plain `fetch` instead of the
 * `API.write/read` pipeline, but whose path strings still belong here so this
 * file remains the single source of truth for every `/v1/...` path the client
 * knows about. Always combine with `ApiUtils.getKirokuApiRoot()` for the root.
 *
 * Unlike public routes (which now live in `KIROKU_ROUTES` with
 * `requiresAuth: false`), the entries below cannot or must not go through the
 * pipeline; each says why.
 */
const KIROKU_DIRECT_PATHS = {
  /**
   * Pusher channel authorization. pusher-js drives this call through its own
   * authorizer callback (not our `API.*` layer) and expects a Pusher `{auth}`
   * payload back rather than an Onyx response envelope, so it can never be a
   * pipeline command. It is also authenticated: the fetch attaches an
   * `Authorization: Bearer <ID token>` header manually. See
   * `Pusher/kirokuAuthorizer`.
   */
  PUSHER_AUTH: '/v1/pusher/auth',

  /**
   * Unauthenticated health check. Used as NetInfo's internet-reachability
   * probe target (see `UserConnectionContext`): the probe is a bare `fetch`
   * driven by the NetInfo library itself, so it can never go through the
   * pipeline.
   */
  HEALTHZ: '/v1/healthz',

  /**
   * Product events (docs/experiments.md §3.3). Sent beside the pipeline so that
   * a stuck event never waits in front of a drink, and its refusal neither signs
   * the user out nor raises an alert. Authenticated: the fetch attaches the ID
   * token itself. See `ProductEvents/sendEvents`.
   */
  EVENTS: '/v1/events',

  /**
   * The Apple Watch's own sign-in: a single-use code for this phone's watch,
   * and the end of every watch linked through this phone. A refusal of either
   * only means "not now", but the pipeline signs the user out on a 401, and
   * `WATCH_UNLINK` runs inside sign-out. It would also print the code in debug
   * builds. See `WatchBridge/WatchLink`.
   */
  WATCH_LINK_CODE: '/v1/watch/link-code',
  WATCH_UNLINK: '/v1/watch/unlink',
} as const;

/** Returns the kiroku-api route for a command, or undefined for an unknown one. */
function getKirokuRoute(command: string): KirokuRoute | undefined {
  return (KIROKU_ROUTES as Partial<Record<string, KirokuRoute>>)[command];
}

export {getKirokuRoute, KIROKU_DIRECT_PATHS};
export type {KirokuRoute};
