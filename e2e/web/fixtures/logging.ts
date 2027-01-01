import {expect, type Locator, type Page} from '@playwright/test';
import {SessionPage} from '../pages/SessionPage';
import {forgetSightings, readSightings, type Sightings} from './plus';

/**
 * Logging a session the way a finger does it, for the specs that guard the way
 * to it (docs/premium.md, 4.2). Playwright's own click waits until nothing
 * covers a button and then goes on as if nothing had. This one taps the place
 * where the button is, as soon as it's there, and keeps the time that took.
 *
 * That time is mostly the machine's: the same step differs by seconds from run
 * to run. To compare two runs, take them `onPageClock`.
 */

export type LoggingRun = {
  /** How long each button took to be there for a finger, by step, in ms */
  waits: Record<string, number>;
  /** What came up from the first tap to the return to Home */
  sightings: Sightings;
};

/** Waits until a finger could tap a button. `ms` is the time that took. */
type Reach = (
  target: Locator,
  name: string,
) => Promise<{x: number; y: number; ms: number}>;

type Spot = {
  x: number;
  y: number;
  isOnTop: boolean;
  isStill: boolean;
  top: string;
};

/** Where a button is, and what a finger would touch there. */
async function findSpot(
  target: Locator,
  frames = 2,
): Promise<Spot | undefined> {
  if ((await target.count()) === 0) {
    return undefined;
  }
  return target
    .evaluate(async (element, framesToWait): Promise<Spot> => {
      const getCentre = () => {
        const {left, top, width, height} = element.getBoundingClientRect();
        return {x: left + width / 2, y: top + height / 2};
      };
      const before = getCentre();
      // On a busy machine two looks can fall into one frame of an animation.
      for (let frame = 0; frame < framesToWait; frame += 1) {
        await new Promise(resolve => {
          requestAnimationFrame(resolve);
        });
      }
      const {x, y} = getCentre();
      const hit = document.elementFromPoint(x, y);
      const named = hit?.closest('[data-testid],[aria-label]');
      return {
        x,
        y,
        isOnTop: !!hit && element.contains(hit),
        isStill: x === before.x && y === before.y,
        top:
          named?.getAttribute('data-testid') ??
          named?.getAttribute('aria-label') ??
          'something without a name',
      };
    }, frames)
    .catch(() => undefined);
}

/** Wait until a finger could tap a button. Resolves with the time it took. */
export const waitUntilOnTop: Reach = async (target, name) => {
  const startedAt = Date.now();
  let last: Spot | undefined;
  await expect
    .poll(
      async () => {
        const spot = await findSpot(target);
        const isStill =
          !!spot?.isStill && spot.x === last?.x && spot.y === last.y;
        last = spot;
        if (!spot) {
          return 'not there';
        }
        if (!spot.isOnTop) {
          return `under ${spot.top}`;
        }
        return isStill ? 'on top' : 'moving';
      },
      {
        message: `${name} is there to tap`,
        intervals: [50],
        timeout: 10_000,
      },
    )
    .toBe('on top');
  return {x: last?.x ?? 0, y: last?.y ?? 0, ms: Date.now() - startedAt};
};

/** How far the page's clock goes between two looks at a button */
const TICK_MS = 50;

/**
 * Give a page whose clock stands still the time for what doesn't go by it:
 * rendering, storage, the answers of a server. It's done once it answers at
 * once a few times in a row. On a machine too busy for that, 3 seconds do.
 */
async function letPageFinish(page: Page): Promise<void> {
  const startedAt = Date.now();
  let quickAnswers = 0;
  while (quickAnswers < 3 && Date.now() - startedAt < 3_000) {
    await page.waitForTimeout(30);
    const askedAt = Date.now();
    await page.evaluate(
      () =>
        new Promise<void>(resolve => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve();
          channel.port2.postMessage(undefined);
        }),
    );
    quickAnswers = Date.now() - askedAt < 40 ? quickAnswers + 1 : 0;
  }
}

/**
 * Run something with the page's clock stopped, moved on only while a button
 * isn't there yet. The waits are then the ones the app makes, its timers and
 * animations, to the nearest tick, however busy the machine is. The work the
 * app does isn't in them. The test installs the clock before it opens the app.
 */
export async function onPageClock<T>(
  page: Page,
  run: (reach: Reach) => Promise<T>,
): Promise<T> {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
  const result = await run(async (target, name) => {
    let last: Spot | undefined;
    for (let ms = 0; ms <= 10_000; ms += TICK_MS) {
      await letPageFinish(page);
      const spot = await findSpot(target, 0);
      if (spot?.isOnTop && spot.x === last?.x && spot.y === last.y) {
        return {x: spot.x, y: spot.y, ms};
      }
      last = spot;
      await page.clock.runFor(TICK_MS);
    }
    throw new Error(
      `${name} wasn't there to tap in 10 s of the page's clock: ${last ? `under ${last.top}` : 'not there'}`,
    );
  });
  await page.clock.resume();
  return result;
}

export async function tap(
  page: Page,
  target: Locator,
  name: string,
  reach: Reach = waitUntilOnTop,
): Promise<number> {
  const {x, y, ms} = await reach(target, name);
  await page.mouse.click(x, y);
  return ms;
}

/** From the start button to a session with its first drink to tap. */
export async function startLive(
  page: Page,
  reach: Reach = waitUntilOnTop,
): Promise<LoggingRun['waits']> {
  const start = await tap(
    page,
    new SessionPage(page).fab(),
    'The start button',
    reach,
  );
  return {start, ...(await goLive(page, 0, reach))};
}

/** From the open menu on: "Live" or "Today", and the session with its first drink. */
export async function goLive(
  page: Page,
  pauseInMenu = 0,
  reach: Reach = waitUntilOnTop,
): Promise<LoggingRun['waits']> {
  const session = new SessionPage(page);
  if (pauseInMenu > 0) {
    await page.waitForTimeout(pauseInMenu);
  }
  const live = await tap(
    page,
    session.liveSessionMenuItem(),
    '"Live" or "Today"',
    reach,
  );
  const drink = (await reach(session.firstAddDrinkButton(), 'The first drink'))
    .ms;
  return {live, drink};
}

/** Start a session on Home, log two drinks, end it, and go back to Home. */
export async function logSession(
  page: Page,
  reach: Reach = waitUntilOnTop,
): Promise<LoggingRun> {
  const session = new SessionPage(page);
  await forgetSightings(page);
  const waits = await startLive(page, reach);

  await expect(session.totalUnits()).toHaveText('0');
  await tap(page, session.firstAddDrinkButton(), 'The first drink', reach);
  await expect(session.totalUnits()).not.toHaveText('0');
  const units = await session.totalUnits().innerText();
  waits.secondDrink = await tap(
    page,
    session.firstAddDrinkButton(),
    'The second drink',
    reach,
  );
  await expect(session.totalUnits()).not.toHaveText(units);

  const asksFirst = (await session.detailsTab().count()) > 0;
  waits.end = await tap(page, session.saveButton(), '"End session"', reach);
  if (asksFirst) {
    waits.confirm = await tap(
      page,
      session.endConfirmButton(),
      '"End session" in the question',
      reach,
    );
  }
  waits.summary = await tap(
    page,
    session.detailConfirmButton(),
    '"Confirm" on the summary',
    reach,
  );
  waits.home = (await reach(session.fab(), 'The start button')).ms;
  return {waits, sightings: await readSightings(page)};
}
