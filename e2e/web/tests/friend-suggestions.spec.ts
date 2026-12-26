import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {trackErrors} from '../fixtures/consoleErrors';
import {
  overrideRemoteFeatureFlags,
  readPersistedOnyxValue,
} from '../fixtures/featureFlags';
import {FriendSuggestionsPage} from '../pages/FriendSuggestionsPage';
import {HomePage} from '../pages/HomePage';

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

/**
 * "People you may know" on Home (docs/friend-suggestions.md). Every case sets
 * the flags itself, in the app-open answer this page gets. The user's sessions,
 * their friends and the people suggested are made up the same way. Apart from
 * the signing in and that answer, the spec stands in for the server: every write
 * is answered here, and one that isn't fails the case, so nothing reaches the
 * shared account.
 */
const FLAGS = {SESSION_FEED: true, FRIEND_SUGGESTIONS: true};

const PREFIX = 'suggestions-spec-';
const id = (name: string) => `${PREFIX}${name.toLowerCase()}`;

/** The user's friends, whom the people below share. */
const FRIENDS = ['Kuba', 'Jana', 'Petra'];
/** In the server's order. */
const PEOPLE = ['Terka', 'Ondra', 'Klara', 'Martin', 'Lenka', 'Tomas'];

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

type Suggestions = {
  items?: Record<
    string,
    {rank: number; mutual_friend_count: number; mutual_friend_ids: string[]}
  >;
  fetched_at?: number;
  snoozed_until?: number;
};

const sessionId = (index: number) => id(`session-${index}`);

/** As many sessions as asked for, the first one yesterday. */
function makeSessions(count: number): Record<string, unknown> {
  const now = Date.now();
  return Object.fromEntries(
    Array.from({length: count}, (_, index) => {
      const start = now - (index + 1) * DAY;
      return [
        sessionId(index + 1),
        {
          start_time: start,
          end_time: start + 2 * HOUR,
          type: 'live',
          blackout: false,
          note: '',
          drinks: {[start + 60_000]: {beer: 2}},
        },
      ];
    }),
  );
}

function makeSuggestions(): Suggestions {
  return {
    items: Object.fromEntries(
      PEOPLE.map((name, rank) => {
        const shared = FRIENDS.slice(0, (rank % FRIENDS.length) + 1).map(id);
        return [
          id(name),
          {
            rank,
            mutual_friend_count: shared.length,
            mutual_friend_ids: shared,
          },
        ];
      }),
    ),
    fetched_at: Date.now(),
  };
}

const makeProfiles = (names: string[]) =>
  Object.fromEntries(
    names.map(name => [
      id(name),
      {profile: {display_name: name, photo_url: ''}},
    ]),
  );

/** The app-open answer for a user with these sessions and the friends above. */
function withWorld(updates: OnyxUpdate[], sessionCount: number): OnyxUpdate[] {
  const seen = {
    onyxMethod: 'merge',
    key: 'preferences',
    value: {feed_intro_seen_at: 1000},
  };
  return [
    ...updates.map(update => {
      const byUser = (update.value ?? {}) as Record<
        string,
        Record<string, unknown>
      >;
      if (update.key === 'userDataList') {
        const users = Object.entries(byUser).map(([uid, data]) => [
          uid,
          {
            ...data,
            friends: Object.fromEntries(
              FRIENDS.map(name => [id(name), true]),
            ) as Record<string, boolean>,
            friend_requests: null,
            session_invites: null,
            blocked: null,
            // Nothing older to read.
            earliest_session_at: Date.now() - sessionCount * DAY - HOUR,
          },
        ]);
        return {
          ...update,
          value: {
            ...(Object.fromEntries(users) as Record<string, unknown>),
            ...makeProfiles(FRIENDS),
          },
        };
      }
      if (update.key === 'cachedDrinkingSessions') {
        const users = Object.keys(byUser).map(uid => [
          uid,
          makeSessions(sessionCount),
        ]);
        return {
          ...update,
          value: Object.fromEntries(users) as Record<string, unknown>,
        };
      }
      return update;
    }),
    seen,
  ];
}

type Write = {path: string; body: Record<string, unknown>};

type World = {
  /** Everything the app has written, in order. */
  writes: Write[];
  /** How often the app has asked who to suggest. */
  reads: () => number;
};

/**
 * Answers in the server's place: every write, whatever is asked about the
 * user's sessions or the made-up people, and the suggestion routes. Those keep
 * what was dismissed and hidden, or answer 404 when there are none.
 */
async function serveApi(page: Page, suggestions?: Suggestions): Promise<World> {
  const writes: Write[] = [];
  let reads = 0;
  const served = suggestions;

  const answerWrite = (path: string, body: Record<string, unknown>) => {
    if (served && path.endsWith('/suggestions/dismiss')) {
      delete served.items?.[String(body.userId)];
    }
    if (served && path.endsWith('/suggestions/snooze')) {
      delete served.items;
      served.snoozed_until = Date.now() + 30 * DAY;
    }
    return {json: {jsonCode: 200, onyxData: []}};
  };

  await page.route(
    // Firebase has a `/v1/` of its own, and signs the user in with it.
    url =>
      url.pathname.startsWith('/v1/') &&
      !url.hostname.endsWith('googleapis.com'),
    async route => {
      const request = route.request();
      const {pathname} = new URL(request.url());
      if (request.method() === 'OPTIONS' || pathname.endsWith('/v1/app/open')) {
        await route.fallback();
        return;
      }
      if (request.method() !== 'GET') {
        const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
        writes.push({path: pathname, body});
        await route.fulfill(answerWrite(pathname, body));
        return;
      }
      if (pathname === '/v1/friends/suggestions') {
        reads += 1;
        await route.fulfill(
          served
            ? {
                json: {
                  jsonCode: 200,
                  onyxData: [
                    {
                      onyxMethod: 'set',
                      key: 'friendSuggestions',
                      value: served,
                    },
                    {
                      onyxMethod: 'merge',
                      key: 'userDataList',
                      value: makeProfiles(PEOPLE),
                    },
                  ],
                },
              }
            : {status: 404, json: {message: 'Not Found'}},
        );
        return;
      }
      if (
        pathname.endsWith('/sessions') ||
        pathname.endsWith('/v1/feed') ||
        request.url().includes(PREFIX)
      ) {
        await route.fulfill({
          json: {
            jsonCode: 200,
            onyxData: [],
            sessionsPage: {nextCursor: null, count: 0},
            feedPage: {nextCursor: null, count: 0},
          },
        });
        return;
      }
      await route.fallback();
    },
  );
  return {writes, reads: () => reads};
}

/**
 * Stops every write to the API that nothing above has answered, before it leaves
 * the browser. Returns what it stopped, for the case to fail on.
 */
async function stopRealWrites(page: Page): Promise<string[]> {
  const stopped: string[] = [];
  // For the whole context, as a case may open a second page. The routes of a
  // page come first.
  await page.context().route(
    url => url.hostname.endsWith('kiroku.cz'),
    async route => {
      const request = route.request();
      if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
        await route.fallback();
        return;
      }
      stopped.push(`${request.method()} ${request.url()}`);
      await route.abort();
    },
  );
  return stopped;
}

type OpenOptions = {
  sessionCount?: number;
  suggestions?: Suggestions;
  flags?: Record<string, boolean>;
};

async function openHome(
  page: Page,
  {sessionCount = 4, suggestions, flags = FLAGS}: OpenOptions,
) {
  await overrideRemoteFeatureFlags(page, flags, {
    transformOnyxData: updates => withWorld(updates, sessionCount),
  });
  const world = await serveApi(page, suggestions);
  const homePage = new HomePage(page);
  await homePage.goto();
  return {...world, homePage, row: new FriendSuggestionsPage(page)};
}

const topOf = async (locator: ReturnType<HomePage['feedCard']>) =>
  (await locator.boundingBox())?.y ?? NaN;

/** A finger on the screen, which the mouse of a desktop browser can't be. */
async function dragByTouch(
  page: Page,
  from: {x: number; y: number},
  by: {x: number; y: number},
) {
  const session = await page.context().newCDPSession(page);
  await session.send('Input.synthesizeScrollGesture', {
    x: from.x,
    y: from.y,
    xDistance: by.x,
    yDistance: by.y,
    gestureSourceType: 'touch',
    speed: 1200,
    preventFling: true,
  });
  await session.detach();
}

test.describe('friend suggestions', () => {
  let stoppedWrites: string[] = [];
  test.beforeEach(async ({authedPage}) => {
    stoppedWrites = await stopRealWrites(authedPage);
  });
  test.afterEach(() => {
    expect(stoppedWrites, 'Writes the spec has no answer for').toEqual([]);
  });

  test('come after the second session, and there are more to the side', async ({
    authedPage,
  }) => {
    const errors = trackErrors(authedPage);
    const {homePage, row, reads} = await openHome(authedPage, {
      suggestions: makeSuggestions(),
    });

    await row.bringIntoView();
    await expect(row.row().getByRole('heading')).toHaveText(
      'People you may know',
    );
    await expect(row.person(id('Klara'))).toHaveAccessibleName(
      'Klara, 3 friends in common: Kuba, Jana, Petra',
    );
    const rowTop = await topOf(row.row());
    expect(await topOf(homePage.feedCard(sessionId(2)))).toBeLessThan(rowTop);
    expect(await topOf(homePage.feedCard(sessionId(3)))).toBeGreaterThan(
      rowTop,
    );

    // The dots are in line with the ones on the cards of the feed.
    const dots = await row.menuButton().boundingBox();
    const dotsOfCard = await homePage.feedCardMenu(sessionId(2)).boundingBox();
    expect(dots).toMatchObject({x: dotsOfCard?.x, width: dotsOfCard?.width});

    // To both edges of the screen, with a part of the third card in view.
    const strip = await row.strip().boundingBox();
    expect(strip).toMatchObject({x: 0, width: 393});
    const cards = await row
      .cards()
      .evaluateAll(elements =>
        elements.map(element => element.getBoundingClientRect().toJSON()),
      );
    expect(cards.map(({left}) => Number(left)).slice(0, 3)).toEqual([
      16, 176, 336,
    ]);
    expect(new Set(cards.map(({height}) => Number(height))).size).toBe(1);

    // A wheel, a finger and the arrows all move it.
    await row.card(id('Terka')).hover();
    await authedPage.mouse.wheel(200, 0);
    await expect.poll(() => row.offset()).toBeGreaterThan(100);
    await authedPage.mouse.wheel(-400, 0);
    await expect.poll(() => row.offset()).toBe(0);

    const finger = {
      x: 200,
      y: (strip?.y ?? 0) + (strip?.height ?? 0) / 2,
    };
    await dragByTouch(authedPage, finger, {x: -150, y: 0});
    await expect.poll(() => row.offset()).toBeGreaterThan(100);

    // Two cards on from the nearest edge, then as far as it goes.
    await row.nextButton().click();
    await expect.poll(() => row.offset()).toBe(480);
    await row.nextButton().click();
    await expect(row.nextButton()).toBeDisabled();
    await expect(row.findFriendsCard()).toBeInViewport({ratio: 1});

    // Up and down it's still Home that moves, wherever the finger lands.
    const offset = await row.offset();
    await dragByTouch(authedPage, finger, {x: 0, y: 150});
    await expect.poll(() => topOf(row.row())).toBeGreaterThan(rowTop + 100);
    expect(await row.offset()).toBe(offset);

    expect(reads()).toBe(1);
    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('send a request, open a profile and take a no', async ({authedPage}) => {
    const errors = trackErrors(authedPage);
    const {row, writes, reads, homePage} = await openHome(authedPage, {
      suggestions: makeSuggestions(),
    });
    await row.bringIntoView();

    // The card says so and stays where it is.
    const before = await row.card(id('Ondra')).boundingBox();
    await row.addButton(id('Ondra')).click();
    await expect(row.card(id('Ondra'))).toContainText('Request sent');
    await expect(row.addButton(id('Ondra'))).toHaveCount(0);
    expect(await row.card(id('Ondra')).boundingBox()).toEqual(before);
    await expect
      .poll(() => writes.filter(({path}) => path === '/v1/friends/request'))
      .toHaveLength(1);
    expect(
      writes.find(({path}) => path === '/v1/friends/request')?.body.toUserId,
    ).toBe(id('Ondra'));

    // The X takes the card away, and the next one moves up.
    await row.dismissButton(id('Terka')).click();
    await expect(row.card(id('Terka'))).toHaveCount(0);
    await expect(row.cards()).toHaveCount(PEOPLE.length - 1);
    await expect
      .poll(
        () =>
          writes.find(({path}) => path === '/v1/friends/suggestions/dismiss')
            ?.body.userId,
      )
      .toBe(id('Terka'));

    // Straight after, a tap isn't taken: the cards have only just moved.
    await authedPage.waitForTimeout(500);
    await row.person(id('Klara')).click();
    await authedPage.waitForURL(new RegExp(`/profile/${id('Klara')}`));
    await authedPage.goBack();
    await expect(homePage.screen()).toBeVisible();

    // Nobody dismissed comes back, and the day's answer is still good.
    await authedPage.reload();
    await homePage.waitUntilVisible();
    await expect(row.card(id('Klara'))).toBeAttached();
    await expect(row.card(id('Terka'))).toHaveCount(0);
    expect(reads()).toBe(1);

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('can be hidden for 30 days', async ({authedPage}) => {
    const {row, writes, reads, homePage} = await openHome(authedPage, {
      suggestions: makeSuggestions(),
    });
    await row.bringIntoView();
    await row.chooseFromMenu('Hide for 30 days');
    await expect(row.row()).toHaveCount(0);
    await expect
      .poll(() => writes.map(({path}) => path))
      .toContain('/v1/friends/suggestions/snooze');

    await authedPage.reload();
    await homePage.waitUntilVisible();
    await expect(homePage.feedCard(sessionId(1))).toBeAttached();
    await expect(row.row()).toHaveCount(0);
    const stored = await readPersistedOnyxValue(
      authedPage,
      'friendSuggestions',
    );
    expect(Number(stored?.snoozed_until)).toBeGreaterThan(
      Date.now() + 29 * DAY,
    );
    expect(reads()).toBe(1);
  });

  // The app and the API are deployed separately, so a build can meet a server
  // that doesn't have the routes.
  test('leave no trace on a server without them', async ({authedPage}) => {
    const errors = trackErrors(authedPage);
    const {homePage, row, reads} = await openHome(authedPage, {});
    const distance = async () =>
      (await topOf(homePage.feedCard(sessionId(3)))) -
      (await topOf(homePage.feedCard(sessionId(2))));
    const height = async () =>
      (await homePage.feedCard(sessionId(2)).boundingBox())?.height ?? NaN;

    await expect.poll(reads).toBe(1);
    await expect(homePage.feedCard(sessionId(3))).toBeAttached();
    await expect(row.row()).toHaveCount(0);
    // The usual 12 between two cards.
    expect(Math.round((await distance()) - (await height()))).toBe(12);

    // The browser reports the 404 itself. The app adds nothing to it.
    const others = errors.filter(error => !error.includes('status of 404'));
    expect(others, `Unexpected console errors:\n${others.join('\n')}`).toEqual(
      [],
    );
  });

  test('sit under the calendar without the feed, and nowhere with their own flag off', async ({
    authedPage,
  }) => {
    const {row, homePage, reads} = await openHome(authedPage, {
      suggestions: makeSuggestions(),
      flags: {SESSION_FEED: false, FRIEND_SUGGESTIONS: true},
    });
    await row.bringIntoView();
    expect(await row.strip().boundingBox()).toMatchObject({x: 0, width: 393});
    await expect(homePage.feedCards()).toHaveCount(0);
    expect(reads()).toBe(1);

    const page = await authedPage.context().newPage();
    const off = await openHome(page, {
      suggestions: makeSuggestions(),
      flags: {SESSION_FEED: true, FRIEND_SUGGESTIONS: false},
    });
    await expect(off.homePage.feedCard(sessionId(3))).toBeAttached();
    await expect(off.row.row()).toHaveCount(0);
    expect(off.reads()).toBe(0);
  });
});
