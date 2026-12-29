import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {trackErrors} from '../fixtures/consoleErrors';
import {
  forgetPersistedOnyxValues,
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
  };
}

const makeProfiles = (names: string[]) =>
  Object.fromEntries(
    names.map(name => [
      id(name),
      {profile: {display_name: name, photo_url: ''}},
    ]),
  );

type UserEntry = Record<string, unknown> | null;

/** An update of something kept by user, with other entries for the users in it. */
function mapEntries(
  update: OnyxUpdate,
  makeEntry: (entry: UserEntry) => UserEntry,
): OnyxUpdate {
  const entries = Object.entries(
    (update.value ?? {}) as Record<string, UserEntry>,
  );
  return {
    ...update,
    value: Object.fromEntries(
      entries.map(([uid, entry]) => [uid, makeEntry(entry)]),
    ),
  };
}

/**
 * The app-open answer for a user with these sessions and the friends above. App
 * open clears the user's sessions and friends before it fills them in, and what
 * clears them stays as it is. Without it whatever the browser has stored since
 * the signing in would be there among what's made up.
 */
function withWorld(updates: OnyxUpdate[], sessionCount: number): OnyxUpdate[] {
  return [
    ...updates.map(update => {
      if (update.key === 'userDataList') {
        return mapEntries(update, entry =>
          entry?.friends === null
            ? entry
            : {
                ...entry,
                friends: Object.fromEntries(
                  FRIENDS.map(name => [id(name), true]),
                ),
                friend_requests: {},
                session_invites: {},
                blocked: {},
                // Nothing older to read.
                earliest_session_at: Date.now() - sessionCount * DAY - HOUR,
              },
        );
      }
      if (update.key === 'cachedDrinkingSessions') {
        return mapEntries(update, entry =>
          entry === null ? null : makeSessions(sessionCount),
        );
      }
      return update;
    }),
    {
      onyxMethod: 'merge',
      key: 'userDataList',
      value: makeProfiles(FRIENDS),
    },
    {
      onyxMethod: 'merge',
      key: 'preferences',
      value: {feed_intro_seen_at: 1000},
    },
  ];
}

/**
 * What the app may have stored since the signing in and mustn't start from: who
 * was suggested, how often the row was seen, and the flags of the dev config.
 */
const FORGOTTEN_KEYS = [
  'friendSuggestions',
  'friendSuggestionsPacing',
  'config',
];

/**
 * Every write the app makes in these cases. The first three it makes by itself:
 * when the user was last here, their timezone, and joining a Pusher channel.
 */
const ANSWERED_WRITES = [
  '/v1/status/sync',
  '/v1/preferences',
  '/v1/pusher/auth',
  '/v1/friends/request',
  '/v1/friends/suggestions/dismiss',
  '/v1/friends/suggestions/snooze',
];

type Write = {path: string; body: Record<string, unknown>};

type World = {
  /** Everything the app has written, in order. */
  writes: Write[];
  /** The day of each time the app asked who to suggest. */
  readDays: string[];
};

/**
 * Answers in the server's place: the writes above, whatever is asked about the
 * user's sessions or the made-up people, and the suggestion routes. Those keep
 * what was dismissed and hidden, or answer 404 when there are none. Any other
 * write is left to `stopRealWrites`.
 */
async function serveApi(page: Page, suggestions?: Suggestions): Promise<World> {
  const writes: Write[] = [];
  const readDays: string[] = [];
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
        if (!ANSWERED_WRITES.includes(pathname)) {
          await route.fallback();
          return;
        }
        const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
        writes.push({path: pathname, body});
        await route.fulfill(answerWrite(pathname, body));
        return;
      }
      if (pathname === '/v1/friends/suggestions') {
        readDays.push(new Date().toDateString());
        await route.fulfill(
          served
            ? {
                json: {
                  jsonCode: 200,
                  onyxData: [
                    {
                      onyxMethod: 'set',
                      key: 'friendSuggestions',
                      value: {...served, fetched_at: Date.now()},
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
  return {writes, readDays};
}

/**
 * The app has asked who to suggest, and only once. A case that runs over midnight
 * is right to ask again, so it's once on each day.
 */
function expectOneReadADay(readDays: string[]) {
  expect(readDays).not.toEqual([]);
  expect(readDays).toEqual([...new Set(readDays)]);
}

/**
 * Stops every write to the API that nothing above has answered, before it leaves
 * the browser. Returns what it stopped, for the case to fail on.
 */
async function stopRealWrites(page: Page): Promise<string[]> {
  const stopped: string[] = [];
  // The routes of the page itself come first.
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
  const {set: setFlags} = await overrideRemoteFeatureFlags(page, flags, {
    transformOnyxData: updates => withWorld(updates, sessionCount),
  });
  const world = await serveApi(page, suggestions);
  const homePage = new HomePage(page);
  await forgetPersistedOnyxValues(page, FORGOTTEN_KEYS);
  await homePage.goto();
  return {...world, setFlags, homePage, row: new FriendSuggestionsPage(page)};
}

const topOf = async (locator: ReturnType<HomePage['feedCard']>) =>
  (await locator.boundingBox())?.y ?? NaN;

/** How many moves a drag is made of, and how long the finger takes over each. */
const DRAG_STEPS = 10;
const DRAG_STEP_MS = 16;

/**
 * A finger on the screen, which the mouse of a desktop browser can't be. Its
 * touches are sent one by one: the ready-made `Input.synthesizeScrollGesture`
 * moves nothing in a headless browser on Linux, where the canary runs. The
 * finger goes down and up there without a move in between.
 */
async function dragByTouch(
  page: Page,
  from: {x: number; y: number},
  by: {x: number; y: number},
) {
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove', step: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: [
        {
          x: from.x + (by.x * step) / DRAG_STEPS,
          y: from.y + (by.y * step) / DRAG_STEPS,
        },
      ],
    });
  await touch('touchStart', 0);
  for (let step = 1; step <= DRAG_STEPS; step += 1) {
    await touch('touchMove', step);
    await page.waitForTimeout(DRAG_STEP_MS);
  }
  // Held still before letting go, so it is a drag and not a flick.
  await page.waitForTimeout(100);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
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
    const {homePage, row, readDays} = await openHome(authedPage, {
      suggestions: makeSuggestions(),
    });

    await row.bringIntoView();
    await expect(row.row().getByRole('heading')).toHaveText(
      'People you may know',
    );
    await expect(row.person(id('Klara'))).toHaveAccessibleName(
      'Klara, 3 friends in common',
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

    // Asked again, as Home can have moved since.
    const stripNow = await row.strip().boundingBox();
    const finger = {
      x: 200,
      y: (stripNow?.y ?? 0) + (stripNow?.height ?? 0) / 2,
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

    expectOneReadADay(readDays);
    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('send a request, open a profile and take a no', async ({authedPage}) => {
    const errors = trackErrors(authedPage);
    const {row, writes, readDays, homePage} = await openHome(authedPage, {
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
    expectOneReadADay(readDays);

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('can be hidden for 30 days', async ({authedPage}) => {
    const {row, writes, readDays, homePage} = await openHome(authedPage, {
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
    expectOneReadADay(readDays);
  });

  // The app and the API are deployed separately, so a build can meet a server
  // that doesn't have the routes.
  test('leave no trace on a server without them', async ({authedPage}) => {
    const errors = trackErrors(authedPage);
    const {homePage, row, readDays} = await openHome(authedPage, {});
    const distance = async () =>
      (await topOf(homePage.feedCard(sessionId(3)))) -
      (await topOf(homePage.feedCard(sessionId(2))));
    const height = async () =>
      (await homePage.feedCard(sessionId(2)).boundingBox())?.height ?? NaN;

    await expect.poll(() => readDays.length).toBe(1);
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

  test('sit under the calendar without the feed', async ({authedPage}) => {
    const {row, homePage, readDays} = await openHome(authedPage, {
      suggestions: makeSuggestions(),
      flags: {SESSION_FEED: false, FRIEND_SUGGESTIONS: true},
    });
    await row.bringIntoView();
    expect(await row.strip().boundingBox()).toMatchObject({x: 0, width: 393});
    const days = await homePage
      .calendarDays()
      .evaluateAll(elements =>
        elements.map(element => element.getBoundingClientRect().bottom),
      );
    expect(days.length).toBeGreaterThanOrEqual(28);
    expect(await topOf(row.row())).toBeGreaterThanOrEqual(Math.max(...days));
    await expect(homePage.feedCards()).toHaveCount(0);
    expectOneReadADay(readDays);
  });

  test('are neither there nor asked for with their own flag off', async ({
    authedPage,
  }) => {
    const {row, homePage, writes, readDays, setFlags} = await openHome(
      authedPage,
      {
        suggestions: makeSuggestions(),
        flags: {SESSION_FEED: true, FRIEND_SUGGESTIONS: false},
      },
    );
    await expect(homePage.feedCard(sessionId(3))).toBeAttached();
    await expect
      .poll(() => writes.map(({path}) => path))
      .toContain('/v1/status/sync');
    // Long enough for a question that would come with it.
    await authedPage.waitForTimeout(1000);
    await expect(row.row()).toHaveCount(0);
    expect(readDays).toEqual([]);

    // The same browser does ask with the flag on, so it wasn't something it had
    // stored that kept it from asking.
    setFlags(FLAGS);
    await authedPage.reload();
    await homePage.waitUntilVisible();
    await expect(row.row()).toBeAttached();
    expectOneReadADay(readDays);
  });
});
