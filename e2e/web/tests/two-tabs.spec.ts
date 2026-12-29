import type {BrowserContext, Page} from '@playwright/test';
import type {QueuedRequest} from '../fixtures/e2eHooks';
import {isApi} from '../fixtures/groups';
import {expect, KUBA, NAMES, test} from '../fixtures/joinedSessions';
import type {JoinedStage} from '../fixtures/joinedSessions';
import type {Session} from '../fixtures/joinedWorld';
import {readOnyx} from '../fixtures/reconnect';
import {HomePage} from '../pages/HomePage';
import {SessionPage} from '../pages/SessionPage';

/**
 * Kiroku open in two tabs of one browser. Both send from the queue of unsent
 * writes the browser stores (`PersistedRequests`), so neither may take the
 * other's writes out of it.
 *
 * The server is the stand-in of the joined sessions' specs with one person in
 * it, so nothing is written anywhere. Every drink is a beer.
 */

const HOUR = 60 * 60 * 1000;
const SESSION_OPS_PATH = '/v1/sessions/ops';

/** `ONYXKEYS.PERSISTED_REQUESTS` */
const QUEUE_KEY = 'networkRequestQueue';

type StoredRequest = {data?: {type?: string; payload?: {entryId?: string}}};

declare global {
  interface Window {
    /** Set by `letTabsMissEvents` */
    isMissingEvents?: boolean;
    missedEvents?: Array<string | null>;
  }
}

/** A session that has been running for an hour, without a drink so far */
function addLiveSession({world}: JoinedStage): Session {
  const start = Date.now() - HOUR;
  return world.addSession(KUBA, {
    ongoing: true,
    start_time: start,
    end_time: start,
  });
}

/** Open the running session in a tab that shows Home. */
async function openLiveSession(page: Page): Promise<SessionPage> {
  const session = new SessionPage(page);
  await new HomePage(page).liveSessionCard().click();
  await expect(session.addDrinkButton()).toBeVisible();
  return session;
}

async function addDrinks(session: SessionPage, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    await session.addDrinkButton().click();
  }
}

/** The drinks waiting to be sent, as the browser has them stored */
async function storedDrinks(page: Page): Promise<string[]> {
  const queue = (await readOnyx<StoredRequest[]>(page, QUEUE_KEY)) ?? [];
  return queue
    .filter(({data}) => data?.type === 'add_entry')
    .map(({data}) => data?.payload?.entryId ?? '');
}

/** What a tab itself takes for unsent */
function queuedRequests(page: Page): Promise<QueuedRequest[]> {
  return page.evaluate(() => window.kirokuE2E?.getQueuedRequests() ?? []);
}

/** The drinks the server was sent, each where it came for the first time */
function sentDrinks({world}: JoinedStage): string[] {
  const ids = world
    .callsTo('POST', /^\/v1\/sessions\/ops$/, KUBA)
    .map(({body}) => body as StoredRequest['data'])
    .filter(op => op?.type === 'add_entry')
    .map(op => op?.payload?.entryId ?? '');
  return [...new Set(ids)];
}

/**
 * Let a tab's changes to the session hang on the way to the server. Returns
 * what lets them through.
 */
async function holdSessionWrites(page: Page): Promise<() => void> {
  let letThrough = () => {};
  const isLetThrough = new Promise<void>(resolve => {
    letThrough = resolve;
  });
  await page.route(
    url => isApi(url) && url.pathname === SESSION_OPS_PATH,
    async route => {
      await isLetThrough;
      await route.fallback();
    },
  );
  return letThrough;
}

/**
 * For the tabs opened from now on: `missEvents` keeps the browser's word that
 * another tab stored something from the app, and `hearMissedEvents` passes it
 * on. A busy tab and one in the background are that late by themselves, only
 * not when a test needs it.
 */
async function letTabsMissEvents(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    window.missedEvents = [];
    // Added before the app's own listener, so it can stop that one.
    window.addEventListener('storage', event => {
      if (!window.isMissingEvents || !event.isTrusted) {
        return;
      }
      event.stopImmediatePropagation();
      if (event.newValue) {
        window.missedEvents?.push(event.newValue);
      }
    });
  });
}

function missEvents(page: Page): Promise<void> {
  return page.evaluate(() => {
    window.isMissingEvents = true;
  });
}

function hearMissedEvents(page: Page): Promise<void> {
  return page.evaluate(() => {
    window.isMissingEvents = false;
    window.missedEvents?.splice(0).forEach(newValue => {
      window.dispatchEvent(
        new StorageEvent('storage', {key: 'SYNC_ONYX', newValue}),
      );
    });
  });
}

test.describe('two tabs', {tag: '@dev-build'}, () => {
  test.use({joinedOptions: {people: {[KUBA]: NAMES[KUBA]}}});

  test('keep the drinks of a tab the other one has not heard of', async ({
    joined,
  }) => {
    const {id} = addLiveSession(joined);
    const {context, page: firstPage} = await joined.signIn(KUBA);
    await letTabsMissEvents(context);
    const {page: secondPage} = await joined.openTab(KUBA);
    const first = await openLiveSession(firstPage);
    const second = await openLiveSession(secondPage);

    const letThrough = await holdSessionWrites(firstPage);
    await addDrinks(first, 1);
    await expect
      .poll(async () => (await storedDrinks(firstPage)).length)
      .toBe(1);

    await missEvents(secondPage);
    await addDrinks(first, 2);
    await expect
      .poll(async () => (await storedDrinks(firstPage)).length)
      .toBe(3);
    const fromFirst = await storedDrinks(firstPage);

    // It sends that one, the first one, and whatever else it finds stored.
    await addDrinks(second, 1);
    await expect
      .poll(() => sentDrinks(joined).length)
      .toBeGreaterThanOrEqual(2);
    await expect
      .poll(async () => (await queuedRequests(secondPage)).length)
      .toBe(0);
    await hearMissedEvents(secondPage);

    letThrough();
    await expect
      .poll(() => joined.world.drinks(KUBA, id).length, {
        message: 'the server should have every drink',
      })
      .toBe(4);
    const sent = sentDrinks(joined);
    expect(sent.filter(drink => fromFirst.includes(drink))).toEqual(fromFirst);
    await expect.poll(() => storedDrinks(firstPage)).toEqual([]);
  });

  test('send what both logged at the same time', async ({joined}) => {
    const {id} = addLiveSession(joined);
    const {page: firstPage} = await joined.signIn(KUBA);
    const {page: secondPage} = await joined.openTab(KUBA);
    const first = await openLiveSession(firstPage);
    const second = await openLiveSession(secondPage);

    await Promise.all([addDrinks(first, 5), addDrinks(second, 5)]);

    await expect
      .poll(() => joined.world.drinks(KUBA, id).length, {
        message: 'the server should have every drink',
      })
      .toBe(10);
    await expect.poll(() => storedDrinks(firstPage)).toEqual([]);
  });

  test('leave their unsent drinks to the next start, in order', async ({
    joined,
  }) => {
    const {world} = joined;
    const {id} = addLiveSession(joined);
    const {page: firstPage} = await joined.signIn(KUBA);
    const {page: secondPage} = await joined.openTab(KUBA);
    const first = await openLiveSession(firstPage);
    const second = await openLiveSession(secondPage);

    world.override = ({path}) =>
      path === SESSION_OPS_PATH ? {hang: true} : undefined;
    for (const [index, session] of [first, second, first, second].entries()) {
      await addDrinks(session, 1);
      await expect
        .poll(async () => (await storedDrinks(firstPage)).length)
        .toBe(index + 1);
    }
    const stored = await storedDrinks(firstPage);
    await secondPage.close();
    world.forgetCalls();
    world.override = undefined;
    await firstPage.reload();

    await expect.poll(() => world.drinks(KUBA, id).length).toBe(4);
    expect(sentDrinks(joined)).toEqual(stored);
  });
});
