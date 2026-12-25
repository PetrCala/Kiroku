import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {trackErrors} from '../fixtures/consoleErrors';
import {
  overrideRemoteFeatureFlags,
  readPersistedOnyxValue,
} from '../fixtures/featureFlags';
import {HomePage} from '../pages/HomePage';
import {NotificationsPage} from '../pages/NotificationsPage';
import {SessionPage} from '../pages/SessionPage';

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

/** A session of the user's own, which Kiroku has ended for them. */
const SESSION = 'notifications-spec-session';

const MINUTE = 60 * 1000;

type NotificationList = {
  items: Record<string, {id: string; created_at: number}>;
  seen_at: number;
};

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

/** The user has had this session, whatever else the account holds. */
function withSession(updates: OnyxUpdate[], now: number): OnyxUpdate[] {
  const session = {
    start_time: now - 300 * MINUTE,
    end_time: now - 180 * MINUTE,
    type: 'live',
    blackout: false,
    note: '',
    drinks: {[now - 290 * MINUTE]: {beer: 1}},
  };
  return updates.map(update => {
    if (update.key !== 'cachedDrinkingSessions' || !update.value) {
      return update;
    }
    const byUser = update.value as Record<string, Record<string, unknown>>;
    const withIt = Object.entries(byUser).map(([uid, sessions]) => [
      uid,
      {...sessions, [SESSION]: session},
    ]);
    return {
      ...update,
      value: Object.fromEntries(withIt) as Record<string, unknown>,
    };
  });
}

/** The newest page, as app open and `GET /v1/notifications` both carry it. */
function toUpdate(notifications: NotificationList): OnyxUpdate {
  return {onyxMethod: 'set', key: 'notifications', value: notifications};
}

/** The app-open answer with this list in it, or without any. */
function withNotifications(
  updates: OnyxUpdate[],
  notifications?: NotificationList,
): OnyxUpdate[] {
  const others = updates.filter(update => update.key !== 'notifications');
  return notifications ? [...others, toUpdate(notifications)] : others;
}

type Write = {path: string; body: Record<string, unknown>};

type ServedApi = {
  /** Everything the app has written, in order. */
  writes: Write[];
  /** How many times the app has asked for a page of the list. */
  reads: () => number;
};

/**
 * Answers in the server's place: every write, everything about the made-up
 * people and session, and the notification routes. Those serve this list and
 * keep when it was seen, or answer 404 when there is none.
 */
async function serveApi(
  page: Page,
  notifications?: NotificationList,
): Promise<ServedApi> {
  const writes: Write[] = [];
  let reads = 0;
  let served = notifications;

  /** What the notification routes answer with. */
  const answer = (body?: Record<string, unknown>) => {
    if (!served) {
      return {status: 404, json: {message: 'Not Found'}};
    }
    if (!body) {
      return {json: {jsonCode: 200, onyxData: [toUpdate(served)]}};
    }
    served = {...served, seen_at: Number(body.seenAt)};
    const value = {seen_at: served.seen_at};
    return {
      json: {
        jsonCode: 200,
        onyxData: [{onyxMethod: 'merge', key: 'notifications', value}],
      },
    };
  };

  await page.route(
    // Firebase has a `/v1/` of its own, and signs the user in with it.
    url =>
      url.pathname.startsWith('/v1/') &&
      !url.hostname.endsWith('googleapis.com'),
    async route => {
      const request = route.request();
      const {pathname} = new URL(request.url());
      const isOurs = pathname.startsWith('/v1/notifications');
      const isRead = request.method() === 'GET';
      if (request.method() === 'OPTIONS') {
        await route.fallback();
        return;
      }
      if (isRead && !isOurs && !request.url().includes('notifications-spec-')) {
        await route.fallback();
        return;
      }
      const body = isRead
        ? undefined
        : ((request.postDataJSON() ?? {}) as Record<string, unknown>);
      if (body) {
        writes.push({path: pathname, body});
      } else if (isOurs) {
        reads += 1;
      }
      await route.fulfill(
        isOurs ? answer(body) : {json: {jsonCode: 200, onyxData: []}},
      );
    },
  );
  return {writes, reads: () => reads};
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
    const {writes, reads} = await serveApi(authedPage, served);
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

    // Opened again, nothing is new any more. The newest page is read each time.
    expect(reads()).toBe(1);
    await notifications.open();
    await expect.poll(reads).toBe(2);
    await expect(notifications.sectionHeadings()).toHaveText([
      'Waiting for you · 1',
      'Earlier',
    ]);
    await expect(notifications.row('spec-accepted')).toBeVisible();

    await expect(notifications.acceptButton(REQUEST_KEY)).toHaveAccessibleName(
      'Accept the friend request, Lucie',
    );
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

  test('are still there after the session one of them opened', async ({
    authedPage,
  }) => {
    const errors = trackErrors(authedPage);
    const homePage = new HomePage(authedPage);
    const notifications = new NotificationsPage(authedPage);
    const session = new SessionPage(authedPage);
    const now = Date.now();
    const closed = {
      id: 'spec-closed',
      type: 'session_auto_closed',
      created_at: now - 170 * MINUTE,
      params: {sessionId: SESSION, sessionName: 'Quiz night'},
    };
    const served = {items: {[closed.id]: closed}, seen_at: now};
    await overrideRemoteFeatureFlags(authedPage, FLAG_ON, {
      transformOnyxData: updates =>
        withNotifications(withSession(updates, now), served),
    });
    await serveApi(authedPage, served);

    await homePage.goto();
    await notifications.open();
    for (const leave of [
      session.detailBackButton(),
      session.detailConfirmButton(),
    ]) {
      await notifications.row(closed.id).click();
      await expect(session.summaryScreen()).toBeVisible();
      await leave.click();
      await expect(session.summaryScreen()).toHaveCount(0);
      await expect(notifications.row(closed.id)).toBeVisible();
    }
    // One step each: Home is right behind the list.
    await notifications.goBack();
    await expect(homePage.screen()).toBeVisible();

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
    await overrideRemoteFeatureFlags(authedPage, FLAG_ON, {
      transformOnyxData: updates => withNotifications(withPeople(updates)),
    });
    const {writes, reads} = await serveApi(authedPage);

    await homePage.goto();
    // The request comes with the app-open answer. The list has to open after
    // it: a row that turns up in an open list doesn't take a press at once
    // (`useSteadyPress`).
    await expect
      .poll(() => readPersistedOnyxValue(authedPage, 'userDataList'))
      .toMatchObject({[LUCIE]: {}});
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
    expect(reads()).toBe(1);

    // The browser reports the 404 itself. The app adds nothing to it.
    const others = errors.filter(error => !error.includes('status of 404'));
    expect(others, `Unexpected console errors:\n${others.join('\n')}`).toEqual(
      [],
    );
  });

  test('have no bell while the flag is off', async ({authedPage}) => {
    const homePage = new HomePage(authedPage);
    const notifications = new NotificationsPage(authedPage);
    const served = makeNotifications(Date.now());
    await overrideRemoteFeatureFlags(
      authedPage,
      {NOTIFICATION_BELL: false},
      {
        transformOnyxData: updates =>
          withNotifications(withPeople(updates), served),
      },
    );
    await serveApi(authedPage, served);

    await homePage.goto();
    await expect(homePage.profileEntry()).toBeVisible();
    await expect(notifications.bell()).toHaveCount(0);
  });
});
