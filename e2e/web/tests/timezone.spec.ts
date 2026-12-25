import type {Page, Response} from '@playwright/test';
import {test as sessionTest, expect} from '../fixtures/sessionCleanup';
import {installAssetCache} from '../fixtures/assetCache';
import {trackErrors} from '../fixtures/consoleErrors';
import {trackApiAccess} from '../fixtures/idempotency';
import {readOnyx} from '../fixtures/reconnect';
import {HomePage} from '../pages/HomePage';
import {SessionPage} from '../pages/SessionPage';
import {TimezonePage} from '../pages/TimezonePage';

/**
 * Timezones (`docs/timezones.md`): a timezone picked by hand stays on the
 * account, a session starts in it and reads in its own clock, a finished
 * session can be moved to another one, and an automatic timezone follows the
 * browser.
 *
 * It changes the account's timezone, so it ends by putting the one it found
 * back through the API, and deletes its session with `fixtures/sessionCleanup`.
 */

/** Far from where the suite runs: CI is on UTC. */
const MANUAL_ZONE = 'Asia/Tokyo';

/**
 * Where to move the session. 25 hours apart, so at any instant at least one of
 * them is on another day than `MANUAL_ZONE`.
 */
const OTHER_DAY_ZONES = ['Pacific/Pago_Pago', 'Pacific/Kiritimati'];

/** What the browser of the last step is set to. */
const TRAVEL_ZONE = 'America/New_York';

/** `HH:mm`, as the app shows a time. */
function clockTime(ts: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(ts);
}

/** `Dec 25, 2026`, as the session screens show a day. */
function calendarDay(ts: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(ts);
}

function deviceZone(page: Page): Promise<string> {
  return page.evaluate(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone === 'UTC' ? 'Etc/UTC' : zone;
  });
}

/** The next answer to app open, which brings the account's data. */
function appOpenAnswer(page: Page): Promise<Response> {
  return page.waitForResponse(
    response =>
      new URL(response.url()).pathname.endsWith('/v1/app/open') &&
      response.request().method() === 'GET',
  );
}

/** Whether this is the server accepting `timezone` for the account. */
function isTimezoneWrite(
  response: Response,
  timezone: {selected?: string; automatic: boolean},
): boolean {
  const request = response.request();
  if (
    request.method() !== 'POST' ||
    !new URL(request.url()).pathname.endsWith('/v1/preferences') ||
    !response.ok()
  ) {
    return false;
  }
  const sent = (
    request.postDataJSON() as {
      timezone?: {selected: string; automatic: boolean};
    }
  ).timezone;
  return (
    sent?.automatic === timezone.automatic &&
    (!timezone.selected || sent.selected === timezone.selected)
  );
}

type AccountTimezone = {selected: string; automatic: boolean};

type TimezoneRestore = {
  /** Remember the account's timezone, to put it back once the test is over. */
  remember: () => Promise<void>;
};

const test = sessionTest.extend<{timezoneRestore: TimezoneRestore}>({
  timezoneRestore: async ({authedPage: page}, use) => {
    const apiAccess = trackApiAccess(page);
    let before: AccountTimezone | undefined;
    await use({
      remember: () =>
        expect
          .poll(
            async () => {
              const users = await readOnyx<
                Record<string, {timezone?: AccountTimezone}>
              >(page, 'userDataList');
              before = users?.[apiAccess()?.uid ?? '']?.timezone;
              return before?.selected;
            },
            {message: "the account's timezone"},
          )
          .toBeTruthy(),
    });
    if (!before) {
      return;
    }
    // Stop the app first, so a queued write can't undo the restore.
    await page.goto('about:blank', {timeout: 5_000}).catch(() => {});
    const api = apiAccess();
    const response = api
      ? await page.request
          .post(`${api.root}/v1/preferences`, {
            headers: {authorization: api.authorization},
            data: {timezone: before},
          })
          // The original error would quote the token into the log.
          .catch(() => undefined)
      : undefined;
    if (!response?.ok()) {
      throw new Error(
        `Could not put the test account's timezone back: ${before.selected}, ${before.automatic ? 'automatic' : 'set by hand'}. Do it in Settings, Profile, Timezone.`,
      );
    }
  },
});

test.describe('timezones', () => {
  test('a manual timezone drives sessions, and an automatic one follows the browser', async ({
    authedPage: page,
    browser,
    workerStorageState,
    assetCache,
    sessionCleanup,
    timezoneRestore,
  }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const homePage = new HomePage(page);
    const session = new SessionPage(page);
    const timezones = new TimezonePage(page);

    // Starting over a running session would resume it, and this test would end
    // and delete someone else's. Looked up before anything is changed.
    const opened = appOpenAnswer(page);
    await homePage.goto();
    await opened;
    await expect(homePage.screen()).toBeVisible();
    const ongoing = await readOnyx<{ongoing?: boolean}>(
      page,
      'ongoingSessionData',
    );
    expect(ongoing?.ongoing, 'the account has a live session').toBeFalsy();

    // --- A timezone picked by hand stays -----------------------------------

    await timezones.open();
    const homeZone = await deviceZone(page);
    expect(homeZone).not.toBe(MANUAL_ZONE);
    await timezoneRestore.remember();

    const automatic = timezones.automaticSwitch();
    if ((await automatic.getAttribute('aria-checked')) === 'true') {
      await automatic.click();
    }
    await expect(automatic).not.toBeChecked();

    const picked = page.waitForResponse(response =>
      isTimezoneWrite(response, {selected: MANUAL_ZONE, automatic: false}),
    );
    await timezones.timezoneRow().click();
    await timezones.pick(timezones.selectScreen(), MANUAL_ZONE);
    await picked;
    await expect(timezones.timezoneRow()).toContainText(MANUAL_ZONE);

    // A full load, which boots from storage and a fresh app open.
    const reopened = appOpenAnswer(page);
    await timezones.open();
    await reopened;
    await expect(timezones.automaticSwitch()).not.toBeChecked();
    await expect(timezones.timezoneRow()).toContainText(MANUAL_ZONE);

    // --- A new session starts in it ----------------------------------------

    await homePage.goto();
    await expect(homePage.screen()).toBeVisible();
    const before = Date.now();
    await session.startLiveSession();
    sessionCleanup.add(session.currentSessionId());
    const startedLine = session
      .liveScreen()
      .getByText(/from \d{2}:\d{2}/)
      .first();
    await expect(startedLine).toBeVisible();
    const shownStart = /from (\d{2}:\d{2})/.exec(
      await startedLine.innerText(),
    )?.[1];
    // The instant behind the shown time: a minute between the tap and now.
    let startedAt: number | undefined;
    for (let ts = before; ts <= Date.now() + 60_000; ts += 1_000) {
      if (clockTime(ts, MANUAL_ZONE) === shownStart) {
        startedAt = ts;
        break;
      }
    }
    if (startedAt === undefined || !shownStart) {
      throw new Error(
        `The live session shows ${shownStart}, not the ${MANUAL_ZONE} time ${clockTime(before, MANUAL_ZONE)}`,
      );
    }

    await session.logOneDrink();
    await session.save();
    const summary = session.summaryScreen();
    await expect(
      summary.getByText(
        `${calendarDay(startedAt, MANUAL_ZONE)} · ${shownStart}`,
        {exact: true},
      ),
    ).toBeVisible();
    await expect(summary.getByText(MANUAL_ZONE, {exact: true})).toBeVisible();

    // --- A finished session moves to another timezone ----------------------

    const instant = startedAt;
    const otherZone = OTHER_DAY_ZONES.find(
      zone => calendarDay(instant, zone) !== calendarDay(instant, MANUAL_ZONE),
    );
    if (!otherZone) {
      throw new Error('No zone on another day');
    }

    await session.openEditFromSummary();
    if ((await session.detailsTab().count()) > 0) {
      await session.detailsTab().click();
    }
    const sessionZoneRow = session
      .editScreen()
      .getByRole('menuitem', {name: 'Timezone'});
    await sessionZoneRow.click();
    await timezones.pick(timezones.sessionScreen(), otherZone);
    // The day changes, so it asks first.
    await expect(
      page.getByText('will change the date of this session'),
    ).toBeVisible();
    await page
      .getByRole('button', {name: 'Yes, I know what I am doing'})
      .click();
    await expect(sessionZoneRow).toContainText(otherZone);

    await session.save();
    await expect(
      summary.getByText(
        `${calendarDay(instant, otherZone)} · ${clockTime(instant, otherZone)}`,
        {exact: true},
      ),
    ).toBeVisible();
    await expect(summary.getByText(otherZone, {exact: true})).toBeVisible();

    // --- An automatic timezone follows the browser -------------------------

    await timezones.open();
    const restored = page.waitForResponse(response =>
      isTimezoneWrite(response, {selected: homeZone, automatic: true}),
    );
    await timezones.automaticSwitch().click();
    await restored;
    await expect(timezones.timezoneRow()).toContainText(homeZone);
    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
    // This page would otherwise hear of the change below and could answer it.
    await page.goto('about:blank');

    const travelContext = await browser.newContext({
      storageState: workerStorageState,
      timezoneId: TRAVEL_ZONE,
    });
    try {
      await installAssetCache(travelContext, assetCache);
      const travelPage = await travelContext.newPage();
      const travelErrors = trackErrors(travelPage);
      let hasFollowed = false;
      travelPage.on('response', response => {
        hasFollowed ||= isTimezoneWrite(response, {
          selected: TRAVEL_ZONE,
          automatic: true,
        });
      });
      await new HomePage(travelPage).goto();
      // It follows on load, or else on the next focus: the saved sign-in can
      // hold an older account that the load compares against.
      await expect
        .poll(async () => {
          await travelPage.evaluate(() =>
            window.dispatchEvent(new Event('focus')),
          );
          return hasFollowed;
        })
        .toBe(true);
      const travel = new TimezonePage(travelPage);
      await travel.open();
      await expect(travel.timezoneRow()).toContainText(TRAVEL_ZONE);
      expect(
        travelErrors,
        `Unexpected console errors:\n${travelErrors.join('\n')}`,
      ).toEqual([]);
      await travelPage.unrouteAll({behavior: 'ignoreErrors'});
    } finally {
      await travelContext.close();
    }
  });
});
