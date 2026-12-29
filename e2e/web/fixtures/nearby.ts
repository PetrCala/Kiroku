import {createHash} from 'node:crypto';
import type {Page} from '@playwright/test';
import {overrideRemoteFeatureFlags} from './featureFlags';
import {fetchAnswer} from './fetchAnswer';

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

type ApiAnswer = {jsonCode?: number; onyxData?: OnyxUpdate[]};

type Match = {
  at: number;
  expires_at: number;
  action: 'invite' | 'ask';
  asked_by_friend?: true;
  asked_by_me?: true;
  ended?: true;
};

type SentRequest = {method: string; path: string; body: unknown};

/** The user's running session, which exists in this page only. */
const NEARBY_SESSION_ID = 'nearby-spec-session';

/** The made-up friends carry this, so nothing about them reaches the server. */
const FRIEND_ID_PREFIX = 'nearby-spec-';

const FLAGS = {
  NEARBY_FRIENDS: true,
  SHARED_SESSIONS: true,
  SESSION_OPS: true,
  SESSIONS_V2_SCHEMA: true,
};

type NearbyServer = {
  /** Every request to `/v1/nearby`, in order. */
  nearbyRequests: SentRequest[];

  /** Every other write the app sent. */
  writes: SentRequest[];

  /** Who might be nearby, by friend. Goes out with the next answer. */
  matches: Record<string, Match>;
};

type NearbyServerOptions = {
  /** The user's friends in this page: id to name. */
  friends: Record<string, string>;

  /** More feature flags for this page. */
  flags?: Record<string, boolean>;

  /** Change the rest of the app-open answer. */
  transformOnyxData?: (updates: OnyxUpdate[]) => OnyxUpdate[];
};

/** A match found just now, an hour from going away. */
function makeMatch(changes: Partial<Match> = {}): Match {
  const at = Date.now();
  return {at, expires_at: at + 60 * 60 * 1000, action: 'invite', ...changes};
}

/** A session with one drink, started 40 minutes ago and still running. */
function makeLiveSession() {
  const startTime = Date.now() - 40 * 60 * 1000;
  return {
    schema_version: 2,
    visibility: 'friends',
    start_time: startTime,
    end_time: startTime,
    ongoing: true,
    timezone: 'Europe/Prague',
    entries: {e1: {ts: startTime + 1000, key: 'beer', count: 1}},
  };
}

/**
 * The kiroku-api half of nearby friends (docs/nearby-join.md, 4), played in the
 * page. The user has a session running and the given friends, and every write is
 * answered here, so nothing reaches the shared account. Attach before the first
 * navigation.
 */
async function serveNearby(
  page: Page,
  {
    friends,
    flags = {},
    transformOnyxData = updates => updates,
  }: NearbyServerOptions,
): Promise<NearbyServer> {
  const server: NearbyServer = {nearbyRequests: [], writes: [], matches: {}};
  const session = makeLiveSession();
  const preferences: {
    nearby_enabled: boolean;
    nearby_device?: string;
    nearby_friends: Record<string, boolean>;
  } = {nearby_enabled: false, nearby_friends: {}};

  /** The user's stored sessions with the made-up one as the only one running. */
  const withLiveSession = (updates: OnyxUpdate[]): OnyxUpdate[] =>
    updates.map(update => {
      if (update.key !== 'cachedDrinkingSessions' || !update.value) {
        return update;
      }
      const byUser = update.value as Record<
        string,
        Record<string, {ongoing?: boolean}> | null
      >;
      const value = Object.fromEntries(
        Object.entries(byUser).map(([uid, sessions]) => [
          uid,
          {
            ...Object.fromEntries(
              Object.entries(sessions ?? {}).filter(
                ([, stored]) => !stored?.ongoing,
              ),
            ),
            [NEARBY_SESSION_ID]: session,
          },
        ]),
      );
      return {...update, value};
    });

  const withFriends = (updates: OnyxUpdate[]): OnyxUpdate[] =>
    updates.map(update => {
      if (update.key === 'preferences') {
        return {
          ...update,
          value: {...(update.value as object), ...preferences},
        };
      }
      if (update.key !== 'userDataList' || !update.value) {
        return update;
      }
      const users = Object.entries(
        update.value as Record<string, Record<string, unknown>>,
      ).map(([uid, data]) => [
        uid,
        {
          ...data,
          friends: Object.fromEntries(
            Object.keys(friends).map(friendID => [friendID, true]),
          ),
          session_invites: null,
        },
      ]);
      const people = Object.entries(friends).map(([uid, name]) => [
        uid,
        {profile: {display_name: name, photo_url: ''}},
      ]);
      return {
        ...update,
        value: Object.fromEntries([...users, ...people]) as Record<
          string,
          unknown
        >,
      };
    });

  await overrideRemoteFeatureFlags(
    page,
    {...FLAGS, ...flags},
    {
      transformOnyxData: updates =>
        transformOnyxData(withLiveSession(withFriends(updates))),
    },
  );

  /** What `/v1/nearby/*` answers: always the whole set of matches. */
  const answerNearby = (path: string, body: unknown): ApiAnswer => {
    const {
      deviceId,
      enabled,
      friends: picked,
      friendId,
    } = (body ?? {}) as {
      deviceId?: string;
      enabled?: boolean;
      friends?: Record<string, boolean>;
      friendId?: string;
    };
    const onyxData: OnyxUpdate[] = [];
    if (path.endsWith('/settings')) {
      if (enabled !== undefined) {
        preferences.nearby_enabled = enabled;
        // Every device of the account reads this, so it isn't the id itself.
        preferences.nearby_device = createHash('sha256')
          .update(deviceId ?? '')
          .digest('hex');
      }
      Object.assign(preferences.nearby_friends, picked);
      onyxData.push({
        onyxMethod: 'merge',
        key: 'preferences',
        value: {...preferences},
      });
    }
    if (path.endsWith('/dismiss') && friendId) {
      delete server.matches[friendId];
    }
    if (path.endsWith('/ask') && friendId && server.matches[friendId]) {
      server.matches[friendId].asked_by_me = true;
    }
    if (path.endsWith('/clear') || !preferences.nearby_enabled) {
      server.matches = {};
    }
    onyxData.push({
      onyxMethod: 'set',
      key: 'nearbyMatches',
      value: {...server.matches},
    });
    return {jsonCode: 200, onyxData};
  };

  await page.route(
    // Firebase has a `/v1/` of its own, and signs the user in with it.
    url =>
      url.pathname.startsWith('/v1/') &&
      !url.hostname.endsWith('googleapis.com'),
    async route => {
      const request = route.request();
      const {pathname} = new URL(request.url());
      if (request.method() === 'OPTIONS') {
        await route.fallback();
        return;
      }
      const sent: SentRequest = {
        method: request.method(),
        path: pathname,
        body: request.postDataJSON() as unknown,
      };
      if (pathname.startsWith('/v1/nearby/')) {
        server.nearbyRequests.push(sent);
        await route.fulfill({json: answerNearby(pathname, sent.body)});
        return;
      }
      if (request.method() !== 'GET') {
        server.writes.push(sent);
        const {userIds} = (sent.body ?? {}) as {userIds?: string[]};
        const invites = Object.fromEntries(
          (userIds ?? []).map(userId => [userId, 'invited']),
        );
        await route.fulfill({json: {jsonCode: 200, onyxData: [], invites}});
        return;
      }
      if (
        request.url().includes(FRIEND_ID_PREFIX) ||
        pathname === '/v1/notifications'
      ) {
        await route.fulfill({json: {jsonCode: 200, onyxData: []}});
        return;
      }
      if (/\/v1\/users\/[^/]+\/sessions$/.test(pathname)) {
        const response = await fetchAnswer(route);
        if (!response) {
          return;
        }
        if (!response.ok()) {
          await route.fulfill({response});
          return;
        }
        const answer = (await response.json()) as ApiAnswer;
        await route.fulfill({
          response,
          json: {...answer, onyxData: withLiveSession(answer.onyxData ?? [])},
        });
        return;
      }
      await route.fallback();
    },
  );
  return server;
}

export {FRIEND_ID_PREFIX, NEARBY_SESSION_ID, makeMatch, serveNearby};
export type {Match, NearbyServer};
