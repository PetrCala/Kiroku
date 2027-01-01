import type {Locator, Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {trackErrors} from '../fixtures/consoleErrors';
import {
  overrideRemoteFeatureFlags,
  readPersistedFeatureFlags,
} from '../fixtures/featureFlags';
import {HomePage} from '../pages/HomePage';

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

/**
 * The sessions on a profile (docs/session-feed.md, 10): with `SESSION_FEED` on,
 * that person's sessions follow the calendar as the cards of Home's feed. The
 * friend here exists in this page only, and every write is answered in the
 * browser, so nothing reaches the shared account.
 */
const FRIEND = 'profile-spec-friend';
const FRIEND_NAME = 'Made-up friend';
const PHOTO_SESSION = 'profile-spec-recent-2';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Six sessions inside the calendar's window and 25 far below it, newest first:
 * a full page of 20 and then the last 11.
 */
const SESSIONS = [
  ...Array.from({length: 6}, (_, i) => ({id: `recent-${i}`, age: i * 5 + 2})),
  ...Array.from({length: 25}, (_, i) => ({id: `old-${i}`, age: 200 + i * 3})),
].map(({id, age}) => {
  const start = Date.now() - age * DAY;
  const sessionId = `profile-spec-${id}`;
  return {
    id: sessionId,
    session: {
      schema_version: 2,
      start_time: start,
      end_time: start + 60 * 60 * 1000,
      timezone: 'Europe/Prague',
      entries: {e1: {ts: start, key: 'beer', count: 2}},
      ...(sessionId === PHOTO_SESSION && {
        photos: {
          p1: {
            path: 'session_images/e2e/p1/photo.png',
            w: 4,
            h: 3,
            added_at: start,
            added_by: FRIEND,
          },
        },
      }),
    },
  };
});
const IDS = SESSIONS.map(({id}) => id);

const PHOTO_URL = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#2a7f62"/><circle cx="200" cy="150" r="90" fill="#f2c14e"/></svg>',
)}`;

/**
 * A session the calendar's read still carries and no page does: the device holds
 * it, and its owner has since deleted it or made it private.
 */
const GONE = {
  id: 'profile-spec-gone',
  start: Date.now() - DAY,
};

/** One read of the friend's sessions: its query, and what a page answered. */
type SessionsRead = {
  from: number | null;
  before: number | null;
  limit: number | null;
  nextCursor?: number | null;
};

function merge(key: string, value: unknown): OnyxUpdate {
  return {onyxMethod: 'merge', key, value};
}

type FriendOptions = {
  /** Whether the calendar's read carries the session that's gone */
  hasGoneSession?: boolean;

  /** The pages of sessions aren't answered before this resolves */
  holdPages?: Promise<void>;
};

/** Put the friend in the signed-in user's list, and answer all about them. */
async function serveFriend(
  page: Page,
  isFeedOn: boolean,
  {hasGoneSession = false, holdPages}: FriendOptions = {},
) {
  const reads: SessionsRead[] = [];
  let preferences: unknown;

  await overrideRemoteFeatureFlags(
    page,
    {SESSION_FEED: isFeedOn},
    {
      transformOnyxData: updates => {
        preferences =
          updates.find(update => update.key === 'preferences')?.value ??
          preferences;
        return updates.map(update => {
          if (update.key !== 'userDataList' || !update.value) {
            return update;
          }
          const byUser = update.value as Record<string, object | null>;
          return {
            ...update,
            value: Object.fromEntries(
              Object.entries(byUser).map(([uid, data]) => [
                uid,
                {...data, friends: {[FRIEND]: true}},
              ]),
            ),
          };
        });
      },
    },
  );

  await page.route(
    // Firebase has a `/v1/` of its own, and signs the user in with it.
    url =>
      url.pathname.startsWith('/v1/') &&
      !url.hostname.endsWith('googleapis.com'),
    async route => {
      const request = route.request();
      const {pathname, searchParams} = new URL(request.url());
      const answer = (onyxData: OnyxUpdate[], rest: object = {}) =>
        route.fulfill({json: {jsonCode: 200, onyxData, ...rest}});
      const number = (name: string) =>
        searchParams.has(name) ? Number(searchParams.get(name)) : null;

      // The override above answers app open, and Pusher's auth is no write.
      if (
        request.method() === 'OPTIONS' ||
        pathname.endsWith('/v1/app/open') ||
        pathname.endsWith('/v1/pusher/auth')
      ) {
        await route.fallback();
        return;
      }
      if (request.method() !== 'GET') {
        await answer([]);
        return;
      }
      if (pathname.endsWith('/v1/feed')) {
        await answer([{onyxMethod: 'set', key: 'sessionFeed', value: null}], {
          feedPage: {nextCursor: null},
        });
        return;
      }
      // The user's own friends, read again by the profile: still the one.
      if (pathname.endsWith('/friends') && !pathname.includes(FRIEND)) {
        const uid = pathname.split('/').at(-2) ?? '';
        await answer([
          merge('userDataList', {[uid]: {friends: {[FRIEND]: true}}}),
        ]);
        return;
      }
      if (
        pathname.endsWith('/v1/images/session-photos') &&
        searchParams.get('uid') === FRIEND
      ) {
        await answer([], {
          photos: {
            p1: {
              ...SESSIONS[2].session.photos?.p1,
              url: PHOTO_URL,
              expires_at: Date.now() + 15 * 60 * 1000,
            },
          },
        });
        return;
      }
      if (!request.url().includes(FRIEND)) {
        await route.fallback();
        return;
      }

      const friend = (data: object) => merge('userDataList', {[FRIEND]: data});
      if (pathname.endsWith('/sessions')) {
        const read: SessionsRead = {
          from: number('from'),
          before: number('before'),
          limit: number('limit'),
        };
        reads.push(read);
        const matching = SESSIONS.filter(
          ({session}) =>
            session.start_time >= (read.from ?? 0) &&
            session.start_time < (read.before ?? Infinity),
        );
        const sent = matching.slice(0, read.limit ?? matching.length);
        if (hasGoneSession && read.limit === null) {
          const {start} = GONE;
          sent.unshift({
            id: GONE.id,
            session: {...SESSIONS[0].session, start_time: start},
          });
        }
        if (read.limit !== null) {
          await holdPages;
        }
        if (read.limit !== null) {
          read.nextCursor =
            matching.length > sent.length
              ? (sent.at(-1)?.session.start_time ?? null)
              : null;
        }
        await answer(
          [
            merge('cachedDrinkingSessions', {
              [FRIEND]: Object.fromEntries(
                sent.map(({id, session}) => [id, session]),
              ),
            }),
          ],
          read.limit === null
            ? {}
            : {
                sessionsPage: {
                  nextCursor: read.nextCursor,
                  count: sent.length,
                },
              },
        );
        return;
      }
      if (pathname.endsWith('/preferences')) {
        await answer([friend({preferences})]);
        return;
      }
      if (pathname.endsWith('/friends')) {
        await answer([friend({friends: {'profile-spec-other': true}})]);
        return;
      }
      await answer([
        friend({profile: {display_name: FRIEND_NAME, photo_url: ''}}),
      ]);
    },
  );

  return {reads};
}

async function openFriendProfile(page: Page, isFeedOn = true) {
  const homePage = new HomePage(page);
  await homePage.goto();
  await expect(homePage.screen()).toBeVisible();
  // The profile is a load of its own. Until the flag is stored, it would start
  // out with the build's default.
  await expect
    .poll(() => readPersistedFeatureFlags(page))
    .toEqual({SESSION_FEED: isFeedOn});
  await page.goto(`/profile/${FRIEND}`);
  const screen = page.getByTestId('Profile Screen');
  await expect(screen).toContainText(FRIEND_NAME);
  return screen;
}

/**
 * Wheel down the list until `target` shows. `onStep` sees every stop on the
 * way: the list only draws the cards near the screen.
 */
async function scrollTo(
  page: Page,
  target: Locator,
  onStep?: () => Promise<void>,
) {
  const list = page.getByTestId('profile-sessions');
  await list.hover();
  await expect(async () => {
    await onStep?.();
    // A card just below the list is "visible" too, so ask where it is. A small
    // step, so the target isn't wheeled past.
    const box = (await target.count()) ? await target.boundingBox() : null;
    const frame = await list.boundingBox();
    if (!box || box.y + box.height > (frame?.y ?? 0) + (frame?.height ?? 0)) {
      await page.mouse.wheel(0, 100);
    }
    await expect(target).toBeInViewport({ratio: 0.8, timeout: 500});
  }).toPass({timeout: 60_000, intervals: [100]});
}

test.describe('sessions on a profile', () => {
  test('lists a friend’s sessions and pages in the older ones', async ({
    authedPage: page,
  }, testInfo) => {
    const errors = trackErrors(page);
    const {reads} = await serveFriend(page, true);
    const screen = await openFriendProfile(page);
    const cards = screen.getByTestId(/^session-feed-card-/);
    const card = (id: string) => screen.getByTestId(`session-feed-card-${id}`);
    await expect(card(IDS[0])).toBeVisible();

    // The first card is below the calendar's last day.
    const days = screen.getByTestId(/^calendar-day-\d{4}-\d{2}-\d{2}$/);
    const lastDay = await days.last().boundingBox();
    const firstCard = await card(IDS[0]).boundingBox();
    expect(firstCard?.y).toBeGreaterThan(
      (lastDay?.y ?? Infinity) + (lastDay?.height ?? 0),
    );

    // Every card met on the way down, in the order it lies on the page.
    const seen: string[] = [];
    const collect = async () => {
      const onScreen = await cards.evaluateAll(elements =>
        elements
          .map(element => ({
            id: element.getAttribute('data-testid') ?? '',
            top: element.getBoundingClientRect().top,
          }))
          .sort((a, b) => a.top - b.top),
      );
      onScreen.forEach(({id}) => {
        const sessionId = id.replace('session-feed-card-', '');
        if (!seen.includes(sessionId)) {
          seen.push(sessionId);
        }
      });
    };

    await scrollTo(page, card(PHOTO_SESSION), collect);
    const photo = card(PHOTO_SESSION).locator('img[src^="data:image/svg"]');
    await expect(photo).toBeVisible();
    await expect
      .poll(() =>
        photo.evaluate(image => (image as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    await testInfo.attach('photo-card', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    const end = screen.getByTestId('session-feed-end');
    await scrollTo(page, end, collect);
    await expect(end).toContainText('No older sessions.');
    await collect();
    expect(seen).toEqual(IDS);

    // The list reads from the top, then below where that page ended.
    const pages = reads.filter(read => read.limit !== null);
    expect(pages.map(read => read.before)).toEqual([null, pages[0].nextCursor]);
    expect(pages.map(read => read.limit)).toEqual([20, 20]);
    expect(pages[1].nextCursor).toBeNull();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('drops a held session that the top page doesn’t carry', async ({
    authedPage: page,
  }) => {
    let answerPages = () => {};
    const holdPages = new Promise<void>(resolve => {
      answerPages = resolve;
    });
    await serveFriend(page, true, {hasGoneSession: true, holdPages});
    const screen = await openFriendProfile(page);
    const gone = screen.getByTestId(`session-feed-card-${GONE.id}`);

    // Until the page answers, the list is what the device holds.
    await expect(gone).toBeVisible();
    answerPages();
    await expect(gone).toHaveCount(0);
    await expect(
      screen.getByTestId(`session-feed-card-${IDS[0]}`),
    ).toBeVisible();
  });

  // `ManageFriendPopover` is mounted beside the list. While it wrapped itself
  // in a view that grows, it took half of the screen from the list.
  test('gives the list all of the screen below the header', async ({
    authedPage: page,
  }) => {
    await serveFriend(page, true);
    const screen = await openFriendProfile(page);

    const list = await screen.getByTestId('profile-sessions').boundingBox();
    expect((list?.y ?? 0) + (list?.height ?? 0)).toBeGreaterThanOrEqual(
      (page.viewportSize()?.height ?? Infinity) - 1,
    );
  });

  test('offers only reporting on a friend’s card, and "Manage" in the header', async ({
    authedPage: page,
  }) => {
    await serveFriend(page, true);
    const screen = await openFriendProfile(page);

    await screen.getByTestId(`session-feed-menu-${IDS[0]}`).click();
    await expect(page.getByText('Report this session')).toBeVisible();
    await expect(page.getByText(`Open ${FRIEND_NAME}'s profile`)).toHaveCount(
      0,
    );
    // The sheet only hears Escape once it has slid in.
    await expect(async () => {
      await page.keyboard.press('Escape');
      await expect(page.getByText('Report this session')).toBeHidden({
        timeout: 1000,
      });
    }).toPass();

    const manage = screen.getByTestId('profile-manage');
    await expect(manage).toHaveAccessibleName('Manage');
    // It's in the header bar: above everything the list holds.
    const button = await manage.boundingBox();
    const list = await screen.getByTestId('profile-sessions').boundingBox();
    expect((button?.y ?? Infinity) + (button?.height ?? 0)).toBeLessThanOrEqual(
      list?.y ?? 0,
    );
    await manage.click();
    await expect(page.getByText('Unfriend', {exact: true})).toBeVisible();
  });

  test('has no "Manage" on your own profile', async ({authedPage: page}) => {
    await serveFriend(page, true);
    const homePage = new HomePage(page);
    await homePage.goto();
    await homePage.openOwnProfile();

    const screen = page.getByTestId('Profile Screen');
    await expect(screen.getByTestId('profile-sessions')).toBeVisible();
    await expect(screen.getByTestId('profile-manage')).toHaveCount(0);
    await expect(screen.getByRole('button', {name: 'Manage'})).toHaveCount(0);
  });

  test('has no cards, and "Manage" at the bottom, with the feed off', async ({
    authedPage: page,
  }) => {
    const {reads} = await serveFriend(page, false);
    const screen = await openFriendProfile(page, false);
    const days = screen.getByTestId(/^calendar-day-\d{4}-\d{2}-\d{2}$/);
    await expect(days.first()).toBeVisible();

    await expect(screen.getByTestId('profile-sessions')).toHaveCount(0);
    await expect(screen.getByTestId(/^session-feed-card-/)).toHaveCount(0);
    await expect(screen.getByTestId('profile-manage')).toHaveCount(0);
    const manage = screen.getByRole('button', {name: 'Manage'});
    await manage.scrollIntoViewIfNeeded();
    const button = await manage.boundingBox();
    const lastDay = await days.last().boundingBox();
    expect(button?.y).toBeGreaterThan(lastDay?.y ?? Infinity);
    expect(reads.filter(read => read.limit !== null)).toEqual([]);
  });
});
