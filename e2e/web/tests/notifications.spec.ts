import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {trackErrors} from '../fixtures/consoleErrors';
import {overrideRemoteFeatureFlags} from '../fixtures/featureFlags';
import {HomePage} from '../pages/HomePage';
import {NotificationsPage} from '../pages/NotificationsPage';

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

/**
 * The notification center (docs/notifications.md): the bell on Home, its number
 * and the list behind it. Every case sets `NOTIFICATION_BELL` itself, in the
 * app-open answer this page gets, so it doesn't matter what the backend says.
 * The people, their requests and the notifications are made up the same way,
 * and every write is answered here, so nothing reaches the shared account.
 */
const FLAG_ON = {NOTIFICATION_BELL: true};

const LUCIE = 'notifications-spec-lucie';
const TERKA = 'notifications-spec-terka';
const BEN = 'notifications-spec-ben';
const NAMES: Record<string, string> = {
  [LUCIE]: 'Lucie',
  [TERKA]: 'Terka',
  [BEN]: 'Ben',
};
const REQUEST_KEY = `friend_request_received:${LUCIE}`;

const MINUTE = 60 * 1000;

/** Two that are new, one of them a request, and one that was seen before. */
function makeNotifications(now: number) {
  const request = {
    id: 'spec-request',
    type: 'friend_request_received',
    key: REQUEST_KEY,
    created_at: now - 5 * MINUTE,
    actor_id: LUCIE,
  };
  const accepted = {
    id: 'spec-accepted',
    type: 'friend_request_accepted',
    created_at: now - 20 * MINUTE,
    actor_id: TERKA,
  };
  const old = {
    id: 'spec-old',
    type: 'friend_via_invite_link',
    created_at: now - 180 * MINUTE,
    actor_id: BEN,
  };
  return {
    items: {[request.id]: request, [accepted.id]: accepted, [old.id]: old},
    seen_at: now - 60 * MINUTE,
  };
}

/** Lucie has asked to be friends, and the profiles of all three are here. */
function withPeople(updates: OnyxUpdate[]): OnyxUpdate[] {
  return updates.map(update => {
    if (update.key !== 'userDataList' || !update.value) {
      return update;
    }
    const byUser = update.value as Record<string, Record<string, unknown>>;
    const users = Object.entries(byUser).map(([uid, data]) => [
      uid,
      {...data, friend_requests: {[LUCIE]: 'received'}, session_invites: null},
    ]);
    const people = Object.entries(NAMES).map(([uid, name]) => [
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
}

/** The app-open answer with this list in it, or without any. */
function withNotifications(
  updates: OnyxUpdate[],
  notifications?: ReturnType<typeof makeNotifications>,
): OnyxUpdate[] {
  const others = updates.filter(update => update.key !== 'notifications');
  return notifications
    ? [
        ...others,
        {onyxMethod: 'set', key: 'notifications', value: notifications},
      ]
    : others;
}

type Write = {path: string; body: Record<string, unknown>};

/**
 * Answers in the server's place: every write, everything about the made-up
 * people, and the notification routes, with `status`. Returns the writes.
 */
async function serveApi(page: Page, status: 200 | 404): Promise<Write[]> {
  const writes: Write[] = [];
  const ok = {json: {jsonCode: 200, onyxData: []}};
  await page.route(
    // Firebase has a `/v1/` of its own, and signs the user in with it.
    url =>
      url.pathname.startsWith('/v1/') &&
      !url.hostname.endsWith('googleapis.com'),
    async route => {
      const request = route.request();
      const {pathname} = new URL(request.url());
      const isOurs = pathname.startsWith('/v1/notifications');
      if (request.method() === 'OPTIONS') {
        await route.fallback();
        return;
      }
      if (request.method() !== 'GET') {
        writes.push({
          path: pathname,
          body: (request.postDataJSON() ?? {}) as Record<string, unknown>,
        });
      } else if (!isOurs && !request.url().includes('notifications-spec-')) {
        await route.fallback();
        return;
      }
      await route.fulfill(
        isOurs && status === 404 ? {status, json: {message: 'Not Found'}} : ok,
      );
    },
  );
  return writes;
}

test.describe('notifications', () => {
  test('are counted on the bell and listed behind it', async ({
    authedPage,
  }, testInfo) => {
    const errors = trackErrors(authedPage);
    const homePage = new HomePage(authedPage);
    const notifications = new NotificationsPage(authedPage);
    const served = makeNotifications(Date.now());
    await overrideRemoteFeatureFlags(authedPage, FLAG_ON, {
      transformOnyxData: updates =>
        withNotifications(withPeople(updates), served),
    });
    const writes = await serveApi(authedPage, 200);
    const seenWrites = () =>
      writes.filter(({path}) => path === '/v1/notifications/seen');

    await homePage.goto();
    await expect(notifications.bellCount()).toHaveText('2');
    await expect(notifications.bell()).toHaveAccessibleName(
      'Notifications, 2 new',
    );

    // The number goes as the list opens, and what was new stays "New".
    await notifications.open();
    await expect(notifications.sectionHeadings()).toHaveText([
      'Waiting for you · 1',
      'New · 1',
      'Earlier',
    ]);
    await expect(notifications.row('spec-accepted')).toContainText(
      'Accepted your friend request',
    );
    await expect(notifications.bellCount()).toHaveCount(0);
    await testInfo.attach('notifications', {
      body: await authedPage.screenshot(),
      contentType: 'image/png',
    });

    // The server is told once, in its own time: that of the newest one.
    await expect.poll(() => seenWrites().length).toBe(1);
    expect(seenWrites()[0].body.seenAt).toBe(
      served.items['spec-request'].created_at,
    );

    await notifications.goBack();
    await expect(notifications.bell()).toHaveAccessibleName('Notifications');

    // Opened again, nothing is new any more.
    await notifications.open();
    await expect(notifications.sectionHeadings()).toHaveText([
      'Waiting for you · 1',
      'Earlier',
    ]);
    await expect(notifications.row('spec-accepted')).toBeVisible();

    await notifications.accept(REQUEST_KEY);
    await expect(notifications.waitingRow(REQUEST_KEY)).toHaveCount(0);
    expect(
      writes.filter(({path}) => path === '/v1/friends/accept'),
    ).toHaveLength(1);
    // On its own, the past needs no heading.
    await expect(notifications.sectionHeadings()).toHaveCount(0);

    await notifications.row('spec-accepted').click();
    await authedPage.waitForURL(new RegExp(`/profile/${TERKA}`));
    expect(seenWrites()).toHaveLength(1);

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  // The app and the API are deployed separately, so a build can meet a server
  // that doesn't have the routes.
  test('look like an empty list on a server without them', async ({
    authedPage,
  }) => {
    const errors = trackErrors(authedPage);
    const homePage = new HomePage(authedPage);
    const notifications = new NotificationsPage(authedPage);
    const reads: string[] = [];
    authedPage.on('request', request => {
      if (
        request.method() === 'GET' &&
        new URL(request.url()).pathname === '/v1/notifications'
      ) {
        reads.push(request.url());
      }
    });
    await overrideRemoteFeatureFlags(authedPage, FLAG_ON, {
      transformOnyxData: updates => withNotifications(withPeople(updates)),
    });
    const writes = await serveApi(authedPage, 404);

    await homePage.goto();
    await expect(notifications.bell()).toHaveAccessibleName('Notifications');
    await expect(notifications.bellCount()).toHaveCount(0);

    // What waits for an answer doesn't come from the notifications.
    await notifications.open();
    await expect(notifications.sectionHeadings()).toHaveText([
      'Waiting for you · 1',
    ]);
    await expect(notifications.waitingRow(REQUEST_KEY)).toContainText('Lucie');

    // Answering still works, and nothing is left behind it.
    await notifications.accept(REQUEST_KEY);
    await expect(notifications.emptyState()).toContainText('Nothing here yet');
    expect(writes.map(({path}) => path)).toContain('/v1/friends/accept');
    expect(writes.map(({path}) => path)).not.toContain(
      '/v1/notifications/seen',
    );
    expect(reads).toHaveLength(1);

    // The browser reports the 404 itself. The app adds nothing to it.
    const others = errors.filter(error => !error.includes('status of 404'));
    expect(others, `Unexpected console errors:\n${others.join('\n')}`).toEqual(
      [],
    );
  });

  test('have no bell while the flag is off', async ({authedPage}) => {
    const homePage = new HomePage(authedPage);
    const notifications = new NotificationsPage(authedPage);
    await overrideRemoteFeatureFlags(
      authedPage,
      {NOTIFICATION_BELL: false},
      {
        transformOnyxData: updates =>
          withNotifications(withPeople(updates), makeNotifications(Date.now())),
      },
    );
    await serveApi(authedPage, 200);

    await homePage.goto();
    await expect(homePage.profileEntry()).toBeVisible();
    await expect(notifications.bell()).toHaveCount(0);
  });
});
