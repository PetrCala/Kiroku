import type {Page, Request, Response} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {HomePage} from '../pages/HomePage';
import {trackErrors} from '../fixtures/consoleErrors';
import {readOnyx} from '../fixtures/reconnect';

/**
 * App open no longer loads the whole session history (Sessions v2 W5, RFC
 * §10): the bootstrap `GET /v1/app/open` carries a `sessionsFrom` floor at the
 * start of the month three months back, so the boot waits for the recent months
 * only. The rest of the history is read right behind it, so it is on the device
 * to use offline. Unflagged.
 *
 * The history then stays on the device: the next cold start asks app open for
 * the same window and reads nothing behind it, as long as no update was
 * published in between that this device has not stored (`SessionHistory`).
 */

/** Values of the matching `ONYXKEYS` entries. */
const ONYX_KEYS = {
  LOADED_FROM: 'sessionsLoadedFrom',
  HISTORY_BASELINE: 'sessionsHistoryBaseline',
} as const;

function isFullHistoryRead(request: Request): boolean {
  const url = new URL(request.url());
  return (
    request.method() === 'GET' &&
    /\/v1\/users\/[^/]+\/sessions$/.test(url.pathname) &&
    url.searchParams.get('from') === '0'
  );
}

function isAppOpen(request: Request): boolean {
  return (
    request.method() === 'GET' &&
    new URL(request.url()).pathname.endsWith('/v1/app/open')
  );
}

/** The user's update counter an app-open answer was taken at. */
async function updateIDOf(response: Response): Promise<number | undefined> {
  const answer = (await response.json()) as {lastUpdateID?: number};
  return answer.lastUpdateID;
}

/**
 * Make this browser a device that has not read the history yet. The signed-in
 * state the suite reuses was saved from a running app, so it can hold a
 * history that app had already read, and then there is nothing to read here.
 * Without the record that it was read, the next app open starts over. Done on
 * a blank page of the app's origin, before the app boots.
 */
async function forgetTheHistoryWasRead(page: Page): Promise<void> {
  const blank = '**/e2e-blank';
  await page.route(blank, route =>
    route.fulfill({contentType: 'text/html', body: '<!doctype html>'}),
  );
  await page.goto('/e2e-blank');
  await page.evaluate(async key => {
    // Opening a store that is not there would create an empty one, which the
    // app could not use. No store means no record to remove.
    const databases = await indexedDB.databases();
    if (!databases.some(database => database.name === 'OnyxDB')) {
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('OnyxDB');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const transaction = open.result.transaction(
          'keyvaluepairs',
          'readwrite',
        );
        transaction.objectStore('keyvaluepairs').delete(key);
        transaction.oncomplete = () => {
          open.result.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  }, ONYX_KEYS.HISTORY_BASELINE);
  await page.unroute(blank);
}

test.describe('windowed app open', () => {
  test('boots with a sessions floor three months back, reads the rest once, and keeps it on the next cold start', async ({
    authedPage,
  }) => {
    const errors = trackErrors(authedPage);
    const homePage = new HomePage(authedPage);
    const opens: Request[] = [];
    const historyReads: Request[] = [];
    authedPage.on('request', request => {
      if (isAppOpen(request)) {
        opens.push(request);
      }
      if (isFullHistoryRead(request)) {
        historyReads.push(request);
      }
    });
    const now = new Date();
    const expectedFloor = new Date(
      now.getFullYear(),
      now.getMonth() - 3,
      1,
    ).getTime();
    const floorOf = (open: Request | undefined) =>
      Number(new URL(open?.url() ?? '').searchParams.get('sessionsFrom'));

    const nextAppOpen = () =>
      authedPage.waitForResponse(response => isAppOpen(response.request()));
    let userID: string | undefined;
    // The history is in storage, not only on the wire: the floor is at 0 for
    // the user, and the record that vouches for it says so too. That record
    // is written last, once the sessions it speaks for are stored.
    const waitUntilHistoryIsStored = async () => {
      await expect
        .poll(async () => {
          const floors = await readOnyx<Record<string, number>>(
            authedPage,
            ONYX_KEYS.LOADED_FROM,
          );
          return floors?.[userID ?? ''];
        })
        .toBe(0);
      await expect
        .poll(async () => {
          const baseline = await readOnyx<{userID?: string; floor?: number}>(
            authedPage,
            ONYX_KEYS.HISTORY_BASELINE,
          );
          return baseline?.userID === userID ? baseline?.floor : undefined;
        })
        .toBe(0);
    };

    // The first launch on a device: the window, then the rest behind it.
    await forgetTheHistoryWasRead(authedPage);
    const firstOpen = nextAppOpen();
    await homePage.goto();
    await expect(homePage.screen()).toBeVisible();
    await expect.poll(() => opens.length).toBeGreaterThan(0);
    expect(floorOf(opens.at(0))).toBe(expectedFloor);
    await expect.poll(() => historyReads.length).toBeGreaterThan(0);
    userID = new URL(historyReads[0].url()).pathname.split('/').at(-2);
    expect(userID).toBeTruthy();
    await waitUntilHistoryIsStored();

    // The next cold start: the same window from app open, nothing behind it.
    //
    // A read here is right only when something was published for the account
    // that this browser never received. The suite's account is shared, so a
    // second runner writing to it between two launches does exactly that. A
    // launch like that proves nothing either way and is repeated; a read
    // after a launch where the counter stood still is the failure.
    let lastUpdateID = await updateIDOf(await firstOpen);
    let wasHistoryKept = false;
    for (let attempt = 0; attempt < 3 && !wasHistoryKept; attempt += 1) {
      historyReads.length = 0;
      const reopened = nextAppOpen();
      await homePage.goto();
      await expect(homePage.screen()).toBeVisible();
      const reopen = await reopened;
      expect(floorOf(reopen.request())).toBe(expectedFloor);
      const updateID = await updateIDOf(reopen);
      // The read goes out as soon as app open has answered when there is one
      // to make, so a few seconds of nothing is the whole proof.
      await authedPage.waitForTimeout(3_000);
      wasHistoryKept = historyReads.length === 0;
      if (!wasHistoryKept) {
        expect(
          updateID,
          'the history was read again though nothing was published in between',
        ).not.toBe(lastUpdateID);
        await waitUntilHistoryIsStored();
      }
      lastUpdateID = updateID;
    }
    expect(
      wasHistoryKept,
      'every launch found updates this browser had not received: is another runner writing to the test account?',
    ).toBe(true);

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });
});
