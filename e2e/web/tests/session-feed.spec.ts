import type {Page, Request} from '@playwright/test';
import {test, expect} from '../fixtures/sessionCleanup';
import {HomePage} from '../pages/HomePage';
import {SessionPage} from '../pages/SessionPage';
import {trackErrors} from '../fixtures/consoleErrors';
import {overrideRemoteFeatureFlags} from '../fixtures/featureFlags';

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

/**
 * The Home session feed (docs/session-feed.md): with the `SESSION_FEED` flag on,
 * Home lists the user's and their friends' sessions below the calendar, newest
 * first. The user's own page in from `GET /v1/users/:uid/sessions?limit=`,
 * friends' from `GET /v1/feed`, and the user's running session joins when it
 * ends. The spec sets the flag itself, through a remote override injected into
 * the app-open response (never written to the shared dev RTDB).
 * Self-cleaning: the session it saves is deleted at the end.
 */

/** A paged sessions read: `limit` marks the feed's shape of the route. */
function isSessionsPageRequest(request: Request): boolean {
  const url = new URL(request.url());
  return (
    request.method() === 'GET' &&
    /\/v1\/users\/[^/]+\/sessions$/.test(url.pathname) &&
    url.searchParams.has('limit')
  );
}

/**
 * Boot with no sessions in the snapshot, whatever the account holds and
 * whatever the API windows to: the feed then has nothing loaded and asks for
 * its first page at once, the same as a windowed boot on a long history.
 * Against an API that pages, the page comes back paged; against an older one
 * the same request answers with everything, which the feed shows just as well.
 */
function withoutSnapshotSessions(updates: OnyxUpdate[]): OnyxUpdate[] {
  return updates.map(update => {
    if (update.key !== 'cachedDrinkingSessions' || !update.value) {
      return update;
    }
    const byUser = update.value as Record<string, unknown>;
    const emptied: Record<string, unknown> = {};
    for (const [uid, sessions] of Object.entries(byUser)) {
      emptied[uid] = sessions === null ? null : {};
    }
    return {...update, value: emptied};
  });
}

/**
 * Boot with no friends, whoever the account has befriended on dev. The feed
 * fills itself until it holds one card, and a friend's card is enough: the
 * user's own side is then never asked for a page.
 */
function withoutFriends(updates: OnyxUpdate[]): OnyxUpdate[] {
  return updates.map(update => {
    if (update.key !== 'userDataList' || !update.value) {
      return update;
    }
    const byUser = update.value as Record<string, Record<string, unknown>>;
    const withoutAny = Object.entries(byUser).map(([uid, data]) => [
      uid,
      {...data, friends: null},
    ]);
    return {
      ...update,
      value: Object.fromEntries(withoutAny) as Record<string, unknown>,
    };
  });
}

const FRIEND_ID = 'feed-spec-friend';
const FRIEND_NAME = 'Made-up friend';
const FRIEND_SESSION_ID = 'feed-spec-session';

/** Give the user one friend, who exists in this page only. */
function withOneFriend(updates: OnyxUpdate[]): OnyxUpdate[] {
  return updates.map(update => {
    if (update.key !== 'userDataList' || !update.value) {
      return update;
    }
    const byUser = update.value as Record<string, Record<string, unknown>>;
    const withFriend = Object.entries(byUser).map(([uid, data]) => [
      uid,
      {...data, friends: {[FRIEND_ID]: true}},
    ]);
    return {
      ...update,
      value: Object.fromEntries(withFriend) as Record<string, unknown>,
    };
  });
}

/** Answer `GET /v1/feed` with one running session of that friend's. */
async function serveFriendSession(page: Page): Promise<Request[]> {
  const requests: Request[] = [];
  const startTime = Date.now() - 70 * 60 * 1000;
  await page.route(
    url => url.pathname.endsWith('/v1/feed'),
    async route => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      requests.push(route.request());
      await route.fulfill({
        json: {
          jsonCode: 200,
          onyxData: [
            {
              onyxMethod: 'set',
              key: 'sessionFeed',
              value: {
                items: {
                  [`${FRIEND_ID}_${FRIEND_SESSION_ID}`]: {
                    owner_uid: FRIEND_ID,
                    session_id: FRIEND_SESSION_ID,
                    session: {
                      schema_version: 2,
                      start_time: startTime,
                      end_time: startTime,
                      ongoing: true,
                      timezone: 'Europe/Prague',
                      entries: {e1: {ts: startTime, key: 'beer', count: 2}},
                    },
                  },
                },
              },
            },
            {
              onyxMethod: 'merge',
              key: 'userDataList',
              value: {
                [FRIEND_ID]: {
                  profile: {display_name: FRIEND_NAME, photo_url: ''},
                },
              },
            },
          ],
          feedPage: {nextCursor: null},
        },
      });
    },
  );
  return requests;
}

function recordSessionsPageRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.on('request', request => {
    if (isSessionsPageRequest(request)) {
      requests.push(request);
    }
  });
  return requests;
}

test.describe('home session feed', () => {
  test('is absent while the flag is off', async ({authedPage}) => {
    const errors = trackErrors(authedPage);
    const homePage = new HomePage(authedPage);
    await overrideRemoteFeatureFlags(authedPage, {SESSION_FEED: false});

    await homePage.goto();
    await expect(homePage.screen()).toBeVisible();
    await expect(homePage.feed()).toHaveCount(0);

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('pages your sessions in, and a running one joins once it ends', async ({
    authedPage,
    sessionCleanup,
  }, testInfo) => {
    const errors = trackErrors(authedPage);
    const homePage = new HomePage(authedPage);
    const session = new SessionPage(authedPage);
    const pageRequests = recordSessionsPageRequests(authedPage);
    let isSnapshotEmptied = true;
    await overrideRemoteFeatureFlags(
      authedPage,
      {SESSION_FEED: true},
      {
        transformOnyxData: updates =>
          withoutFriends(
            isSnapshotEmptied ? withoutSnapshotSessions(updates) : updates,
          ),
      },
    );

    await homePage.goto();
    await expect(homePage.screen()).toBeVisible();
    await expect(homePage.feed()).toBeVisible();

    // With nothing in the snapshot the feed asks the server for its first
    // page, and the request carries the feed's page size.
    await expect.poll(() => pageRequests.length).toBeGreaterThan(0);
    const firstPage = new URL(pageRequests[0].url());
    expect(firstPage.searchParams.get('limit')).toBe('20');
    await expect(homePage.lastSessionBanner()).toHaveCount(0);
    await testInfo.attach('home-feed', {
      body: await authedPage.screenshot(),
      contentType: 'image/png',
    });

    // From here on the snapshot is what the server sends, which always holds a
    // running session. One without it says the session was ended or deleted
    // elsewhere, and the app then closes its screen
    // (`DrinkingSession.syncLocalLiveSessionData`).
    isSnapshotEmptied = false;

    // While you're in a session, the card at the top of Home is it. The feed
    // doesn't say it twice.
    await session.startLiveSession();
    const sessionId = session.currentSessionId();
    sessionCleanup.add(sessionId);
    await session.logOneDrink();
    await homePage.goto();
    await expect(homePage.liveSessionCard()).toBeVisible();
    await expect(homePage.feed()).toBeVisible();
    await expect(homePage.feedCard(sessionId)).toHaveCount(0);

    // It joins when it ends, with a way to its page.
    await homePage.liveSessionCard().click();
    await session.liveScreen().waitFor({state: 'visible'});
    await session.save();
    await homePage.goto();
    await expect(homePage.feedCard(sessionId)).toBeVisible();
    await expect(homePage.feedLiveBadge(sessionId)).toHaveCount(0);
    await testInfo.attach('home-feed-own-card', {
      body: await authedPage.screenshot(),
      contentType: 'image/png',
    });
    await homePage.openLastSession();
    expect(session.currentSessionId()).toBe(sessionId);

    // Clean up: delete it, and the card goes with it.
    await session.openEditFromSummary();
    await session.discardAndConfirm();
    await expect(homePage.screen()).toBeVisible();
    await expect(homePage.feedCard(sessionId)).toHaveCount(0);

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test("shows a friend's running session with a live badge", async ({
    authedPage,
  }, testInfo) => {
    const homePage = new HomePage(authedPage);
    const feedRequests = await serveFriendSession(authedPage);
    await overrideRemoteFeatureFlags(
      authedPage,
      {SESSION_FEED: true},
      {transformOnyxData: withOneFriend},
    );

    await homePage.goto();
    const card = homePage.feedCard(FRIEND_SESSION_ID);
    await expect(card).toBeVisible();
    await expect(card).toContainText(FRIEND_NAME);
    await expect(homePage.feedLiveBadge(FRIEND_SESSION_ID)).toBeVisible();
    await testInfo.attach('home-feed-friend-card', {
      body: await authedPage.screenshot(),
      contentType: 'image/png',
    });

    const firstPage = new URL(feedRequests[0].url());
    expect(firstPage.searchParams.get('limit')).toBe('20');
    expect(firstPage.searchParams.has('before')).toBe(false);
  });
});
