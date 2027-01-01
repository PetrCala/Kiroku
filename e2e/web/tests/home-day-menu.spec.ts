import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/sessionCleanup';
import {trackErrors} from '../fixtures/consoleErrors';
import {isOpOfType} from '../fixtures/e2eHooks';
import {
  forgetPersistedOnyxValues,
  openHomeWithRemoteFlags,
} from '../fixtures/featureFlags';
import {DayOverviewPage, localDateString} from '../pages/DayOverviewPage';
import {HomePage} from '../pages/HomePage';
import {SessionPage} from '../pages/SessionPage';

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

/**
 * Adding drinks by the day they belong to (docs/home-day-menu.md), from the
 * start button on Home and from the calendar. The sessions logged here are real
 * and are deleted afterwards.
 */
const FLAGS = {HOME_DAY_MENU: true, SESSION_FEED: false};

/** The local day `count` days ago. */
function daysAgo(count: number): Date {
  const date = new Date();
  // Noon exists on every day.
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - count);
  return date;
}

/**
 * The account with one old session, so that the days around today are empty
 * whatever other runs have left on them, and Home still has its calendar.
 */
function withEmptyDays(updates: OnyxUpdate[]): OnyxUpdate[] {
  const start = daysAgo(40).getTime();
  const old = {
    'home-day-menu-spec-old': {
      start_time: start,
      end_time: start + 60_000,
      type: 'live',
      timezone: 'UTC',
      blackout: false,
      note: '',
      drinks: {[start]: {beer: 1}},
    },
  };
  return updates.map(update =>
    update.key === 'cachedDrinkingSessions'
      ? {
          ...update,
          value: Object.fromEntries(
            Object.entries((update.value ?? {}) as Record<string, unknown>).map(
              ([uid, sessions]) => [uid, sessions === null ? null : old],
            ),
          ),
        }
      : update,
  );
}

async function openHomeWithEmptyDays(page: Page): Promise<void> {
  // The saved sign-in comes with the sessions that app had.
  await forgetPersistedOnyxValues(page, [
    'cachedDrinkingSessions',
    'ongoingSessionData',
    'sessionsLoadedFrom',
  ]);
  await openHomeWithRemoteFlags(page, FLAGS, {
    transformOnyxData: withEmptyDays,
  });
}

/** Log a drink on the open edit screen, save, and go back to Home. */
async function logAndSave(page: Page): Promise<void> {
  const session = new SessionPage(page);
  await session.logOneDrink();
  await session.save();
  await session.detailConfirmButton().click();
  await expect(session.summaryScreen()).toBeHidden();
}

/** The day has the session now, so a tap on it opens the list with it. */
async function expectSessionOn(
  page: Page,
  day: string,
  sessionId: string,
): Promise<void> {
  const dayOverview = new DayOverviewPage(page);
  await dayOverview.showDay(day);
  await dayOverview.openDay(day);
  await expect(await dayOverview.revealSessionTile(sessionId)).toBeVisible();
}

test.describe('adding drinks by the day', () => {
  test('the start button puts a session on yesterday in three taps', async ({
    authedPage: page,
    sessionCleanup,
  }) => {
    const errors = trackErrors(page);
    const session = new SessionPage(page);
    await openHomeWithEmptyDays(page);

    await session.fab().click();
    await expect(page.getByText('When was it?', {exact: true})).toBeVisible();
    await expect(session.liveSessionMenuItem()).toBeVisible();
    await expect(session.pastSessionMenuItem()).toBeVisible();
    await session.yesterdayMenuItem().click();

    // Straight to the drinks: no date is asked for.
    await expect(session.editScreen()).toBeVisible();
    const sessionId = session.currentSessionId();
    sessionCleanup.add(sessionId);
    await logAndSave(page);

    await expectSessionOn(page, localDateString(daysAgo(1)), sessionId);
    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('a tap on an empty calendar day opens its drinks', async ({
    authedPage: page,
    sessionCleanup,
  }) => {
    const session = new SessionPage(page);
    const dayOverview = new DayOverviewPage(page);
    const day = localDateString(daysAgo(2));
    await openHomeWithEmptyDays(page);

    await dayOverview.showDay(day);
    await dayOverview.dayCell(day).click();
    await expect(session.editScreen()).toBeVisible();
    await expect(dayOverview.screen()).toBeHidden();
    const sessionId = session.currentSessionId();
    sessionCleanup.add(sessionId);
    await logAndSave(page);

    await expectSessionOn(page, day, sessionId);
  });

  test('the start button opens a session that is running', async ({
    authedPage: page,
    sessionCleanup,
  }) => {
    const homePage = new HomePage(page);
    const session = new SessionPage(page);
    await openHomeWithRemoteFlags(page, FLAGS);

    // The reload below would otherwise race the queued start.
    const started = page.waitForResponse(
      response =>
        response.ok() &&
        (response.url().includes('/v1/sessions/update') ||
          (response.url().includes('/v1/sessions/ops') &&
            isOpOfType(response.request().postData(), 'start'))),
    );
    await session.startLiveSession();
    const sessionId = session.currentSessionId();
    sessionCleanup.add(sessionId);
    await started;

    await homePage.goto();
    await expect(homePage.screen()).toBeVisible();
    await expect(session.liveScreen()).toBeHidden();
    await page.getByRole('button', {name: 'Open the running session'}).click();
    await expect(session.liveScreen()).toBeVisible();
    await expect(session.liveSessionMenuItem()).toBeHidden();
    expect(session.currentSessionId()).toBe(sessionId);

    await session.logOneDrink();
    await session.save();
  });
});
