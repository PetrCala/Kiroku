import {expect, type Locator, type Page} from '@playwright/test';
import {SessionPage} from '../pages/SessionPage';
import {forgetSightings, readSightings, type Sightings} from './plus';

/**
 * Logging a session the way a finger does it, for the specs that guard the way
 * to it (docs/premium.md, 4.2). Playwright's own click waits until nothing
 * covers a button and then goes on as if nothing had. This one taps the place
 * where the button is, as soon as it's there, and keeps the time that took.
 */

export type LoggingRun = {
  /** How long each button took to be there for a finger, by step, in ms */
  waits: Record<string, number>;
  /** What came up from the first tap to the return to Home */
  sightings: Sightings;
};

type Spot = {x: number; y: number; isOnTop: boolean; top: string};

/** Where a button is, and what a finger would touch there. */
async function findSpot(target: Locator): Promise<Spot | undefined> {
  if ((await target.count()) === 0) {
    return undefined;
  }
  return target
    .evaluate((element): Spot => {
      const {left, top, width, height} = element.getBoundingClientRect();
      const x = left + width / 2;
      const y = top + height / 2;
      const hit = document.elementFromPoint(x, y);
      const named = hit?.closest('[data-testid],[aria-label]');
      return {
        x,
        y,
        isOnTop: !!hit && element.contains(hit),
        top:
          named?.getAttribute('data-testid') ??
          named?.getAttribute('aria-label') ??
          'something without a name',
      };
    })
    .catch(() => undefined);
}

/** Wait until a finger could tap a button. Resolves with the time it took. */
export async function waitUntilOnTop(
  target: Locator,
  name: string,
): Promise<{x: number; y: number; ms: number}> {
  const startedAt = Date.now();
  let last: Spot | undefined;
  await expect
    .poll(
      async () => {
        const spot = await findSpot(target);
        const isStill = !!last && spot?.x === last.x && spot.y === last.y;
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
}

export async function tap(
  page: Page,
  target: Locator,
  name: string,
): Promise<number> {
  const {x, y, ms} = await waitUntilOnTop(target, name);
  await page.mouse.click(x, y);
  return ms;
}

/** From the start button to a session with its first drink to tap. */
export async function startLive(page: Page): Promise<LoggingRun['waits']> {
  const start = await tap(
    page,
    new SessionPage(page).fab(),
    'The start button',
  );
  return {start, ...(await goLive(page))};
}

/** From the open menu on: "Live", and the session with its first drink. */
export async function goLive(
  page: Page,
  pauseInMenu = 0,
): Promise<LoggingRun['waits']> {
  const session = new SessionPage(page);
  if (pauseInMenu > 0) {
    await page.waitForTimeout(pauseInMenu);
  }
  const live = await tap(page, session.liveSessionMenuItem(), '"Live"');
  const drink = (
    await waitUntilOnTop(session.firstAddDrinkButton(), 'The first drink')
  ).ms;
  return {live, drink};
}

/** Start a session on Home, log two drinks, end it, and go back to Home. */
export async function logSession(page: Page): Promise<LoggingRun> {
  const session = new SessionPage(page);
  await forgetSightings(page);
  const waits = await startLive(page);

  await expect(session.totalUnits()).toHaveText('0');
  await tap(page, session.firstAddDrinkButton(), 'The first drink');
  await expect(session.totalUnits()).not.toHaveText('0');
  const units = await session.totalUnits().innerText();
  waits.secondDrink = await tap(
    page,
    session.firstAddDrinkButton(),
    'The second drink',
  );
  await expect(session.totalUnits()).not.toHaveText(units);

  const asksFirst = (await session.detailsTab().count()) > 0;
  waits.end = await tap(page, session.saveButton(), '"End session"');
  if (asksFirst) {
    waits.confirm = await tap(
      page,
      session.endConfirmButton(),
      '"End session" in the question',
    );
  }
  waits.summary = await tap(
    page,
    session.detailConfirmButton(),
    '"Confirm" on the summary',
  );
  waits.home = (await waitUntilOnTop(session.fab(), 'The start button')).ms;
  return {waits, sightings: await readSightings(page)};
}

export function totalWait({waits}: LoggingRun): number {
  return Object.values(waits).reduce((sum, ms) => sum + ms, 0);
}
