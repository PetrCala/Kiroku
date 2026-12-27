import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {trackErrors} from '../fixtures/consoleErrors';
import {hasE2EHooks} from '../fixtures/e2eHooks';
import {
  forgetPersistedOnyxValues,
  overrideRemoteFeatureFlags,
  readPersistedOnyxValue,
} from '../fixtures/featureFlags';
import {HomePage} from '../pages/HomePage';

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

/**
 * The hour somebody's day starts at (docs/day-boundary.md): which day of the
 * calendar a session is on, and which day is today. Every case sets
 * `DAY_BOUNDARY`, the hour and the sessions itself, in the app-open answer this
 * page gets, and answers every write, so nothing reaches the shared account.
 */
const PREFIX = 'day-boundary-spec-';
const FRIEND = `${PREFIX}friend`;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The hour it is in `timezone`, 0 to 23. */
function getHour(timezone: string, ts = Date.now()): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(ts),
  );
}

/** The date it is in `timezone`, `yyyy-MM-dd`. */
function getDate(timezone: string, ts = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ts);
}

/**
 * A timezone where it's night whenever this runs: past 01:00, and an hour or
 * more before 06:00. The browser is put there, so that "today" depends on the
 * hour. None of them changes its clocks.
 */
const NIGHT_ZONE =
  [
    'Pacific/Honolulu',
    'America/Phoenix',
    'America/Bogota',
    'America/Sao_Paulo',
    'Africa/Abidjan',
    'Africa/Nairobi',
    'Asia/Karachi',
    'Asia/Bangkok',
    'Asia/Tokyo',
    'Pacific/Noumea',
    'Pacific/Tongatapu',
  ].find(timezone => {
    const hour = getHour(timezone);
    return hour >= 1 && hour <= 4;
  }) ?? 'Africa/Abidjan';

test.use({timezoneId: NIGHT_ZONE});

/** The instant it was `hour` on the night zone's date, `daysAgo` days back. */
function getInstant(daysAgo: number, hour: number, minute = 0): number {
  const now = Date.now();
  const date = getDate(NIGHT_ZONE, now - daysAgo * DAY);
  const asUTC = Date.parse(`${date}T00:00:00Z`) + hour * HOUR + minute * MINUTE;
  // None of the zones changes its clocks, so today's offset fits every day.
  const shown = new Date(now).toLocaleString('sv-SE', {timeZone: NIGHT_ZONE});
  const offset = Date.parse(`${shown.replace(' ', 'T')}Z`) - now;
  return Math.round((asUTC - offset) / MINUTE) * MINUTE;
}

const getDay = (daysAgo: number) =>
  getDate(NIGHT_ZONE, Date.now() - daysAgo * DAY);

/** A session with that many beers, ten minutes long. */
function makeSession(start: number, beers: number, type: 'live' | 'edit') {
  return {
    start_time: start,
    end_time: start + 10 * MINUTE,
    type,
    timezone: NIGHT_ZONE,
    blackout: false,
    note: '',
    drinks: {[start + MINUTE]: {beer: beers}},
  };
}

/**
 * Tonight's session, one from 05:30 and one from 06:30 two nights ago, and a
 * day entry. Each has a number of drinks of its own, so a cell of the calendar
 * says which ones it holds.
 */
const makeSessions = () => ({
  [`${PREFIX}tonight`]: makeSession(getInstant(0, 0, 30), 1, 'live'),
  [`${PREFIX}before`]: makeSession(getInstant(2, 5, 30), 2, 'live'),
  [`${PREFIX}after`]: makeSession(getInstant(2, 6, 30), 4, 'live'),
  [`${PREFIX}entry`]: makeSession(getInstant(5, 0), 8, 'edit'),
});

const PREFERENCES = {
  // One unit a beer, so the calendar's number is the number of drinks.
  drinks_to_units: {beer: 1},
  feed_intro_seen_at: 1000,
};

type World = {
  isOn: boolean;
  /** The user's own hour. `null`: they haven't chosen. */
  dayStartHour: number | null;
  friendDayStartHour?: number;
};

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

/** The app-open answer for this user, with a friend who had the same sessions. */
function withWorld(
  updates: OnyxUpdate[],
  {dayStartHour, friendDayStartHour}: World,
): OnyxUpdate[] {
  return [
    ...updates.map(update => {
      if (update.key === 'userDataList') {
        return mapEntries(update, entry =>
          entry?.friends === null
            ? entry
            : {
                ...entry,
                friends: {[FRIEND]: true},
                friend_requests: {},
                session_invites: {},
                blocked: {},
                earliest_session_at: getInstant(40, 12),
              },
        );
      }
      if (update.key === 'cachedDrinkingSessions') {
        return mapEntries(update, entry =>
          entry === null ? null : makeSessions(),
        );
      }
      return update;
    }),
    {
      onyxMethod: 'merge',
      key: 'preferences',
      value: {...PREFERENCES, day_start_hour: dayStartHour},
    },
    {
      onyxMethod: 'merge',
      key: 'userDataList',
      value: {
        [FRIEND]: {
          profile: {display_name: 'Lucie', photo_url: ''},
          friends: {},
          earliest_session_at: getInstant(40, 12),
          preferences: {
            ...PREFERENCES,
            ...(friendDayStartHour !== undefined && {
              day_start_hour: friendDayStartHour,
            }),
          },
        },
      },
    },
    {
      onyxMethod: 'merge',
      key: 'cachedDrinkingSessions',
      value: {[FRIEND]: makeSessions()},
    },
  ];
}

type Write = {path: string; body: Record<string, unknown>};

/**
 * Answers every write, and every question about sessions or the friend, in the
 * server's place. A choice of the hour gets `preferenceStatus`.
 */
async function serveApi(page: Page, preferenceStatus: number) {
  const writes: Write[] = [];
  await page.route(
    // Firebase has a `/v1/` of its own, and signs the user in with it.
    url =>
      url.pathname.startsWith('/v1/') &&
      !url.hostname.endsWith('googleapis.com'),
    async route => {
      const request = route.request();
      const {pathname} = new URL(request.url());
      const isRead = request.method() === 'GET';
      if (request.method() === 'OPTIONS' || pathname.endsWith('/v1/app/open')) {
        await route.fallback();
        return;
      }
      if (
        isRead &&
        !pathname.endsWith('/sessions') &&
        !pathname.endsWith('/v1/feed') &&
        !request.url().includes(PREFIX)
      ) {
        await route.fallback();
        return;
      }
      const body = isRead
        ? {}
        : ((request.postDataJSON() ?? {}) as Record<string, unknown>);
      if (!isRead) {
        writes.push({path: pathname, body});
      }
      if (JSON.stringify(body).includes('day_start_hour')) {
        if (preferenceStatus !== 200) {
          await route.fulfill({
            status: preferenceStatus,
            json: {jsonCode: preferenceStatus, message: 'Invalid preferences'},
          });
          return;
        }
      }
      await route.fulfill({
        json: {
          jsonCode: 200,
          onyxData: [],
          sessionsPage: {nextCursor: null, count: 0},
          feedPage: {nextCursor: null, count: 0},
        },
      });
    },
  );
  return {
    hourWrites: () =>
      writes.filter(({body}) =>
        JSON.stringify(body).includes('day_start_hour'),
      ),
  };
}

async function openHome(page: Page, world: World, preferenceStatus = 200) {
  await overrideRemoteFeatureFlags(
    page,
    {DAY_BOUNDARY: world.isOn, SESSION_FEED: true},
    {transformOnyxData: updates => withWorld(updates, world)},
  );
  const api = await serveApi(page, preferenceStatus);
  const homePage = new HomePage(page);
  await forgetPersistedOnyxValues(page, ['config', 'preferences']);
  await homePage.goto();
  await expect(homePage.screen()).toBeVisible();
  return api;
}

/** What the calendar on `screen` writes on `day`: its date and its units. */
async function expectDay(page: Page, screen: string, day: string, units = '') {
  const calendar = page.getByTestId(screen);
  const cell = calendar.getByTestId(`calendar-day-${day}`);
  // The days here can reach into the month before.
  await calendar
    .getByTestId(/^calendar-day-\d{4}-\d{2}-\d{2}$/)
    .first()
    .waitFor();
  if ((await cell.count()) === 0) {
    await calendar.getByRole('button', {name: 'Previous'}).first().click();
  }
  await expect(cell).toHaveText(`${Number(day.slice(8))}${units}`);
}

const HOME = 'Home Screen';

/**
 * How long ago the card of the session from 06:30 says it was. That one is on the
 * same day at both hours, so only "today" can change it.
 */
async function expectSessionWas(page: Page, howLongAgo: string) {
  await expect(new HomePage(page).feedCard(`${PREFIX}after`)).toContainText(
    howLongAgo,
  );
}

/** Each session on the date the clock showed. */
async function expectCalendarDates(page: Page, screen: string) {
  await expectDay(page, screen, getDay(0), '1');
  await expectDay(page, screen, getDay(1));
  await expectDay(page, screen, getDay(2), '6');
  await expectDay(page, screen, getDay(3));
  await expectDay(page, screen, getDay(5), '8');
}

/** The two from before 06:00 a day earlier, and the day entry where it was. */
async function expectDaysFromSix(page: Page, screen: string) {
  await expectDay(page, screen, getDay(1), '1');
  await expectDay(page, screen, getDay(2), '4');
  await expectDay(page, screen, getDay(3), '2');
  await expectDay(page, screen, getDay(5), '8');
}

test.describe('day boundary', () => {
  test.beforeAll(() => {
    // Otherwise "today" would be the same at both hours.
    expect(getHour(NIGHT_ZONE)).toBeGreaterThanOrEqual(1);
    expect(getHour(NIGHT_ZONE)).toBeLessThan(6);
  });

  test('moves the sessions and today as soon as the hour is chosen', async ({
    authedPage,
  }, testInfo) => {
    const errors = trackErrors(authedPage);
    const {hourWrites} = await openHome(authedPage, {
      isOn: true,
      dayStartHour: null,
    });
    test.skip(
      !(await hasE2EHooks(authedPage)),
      'the hour is chosen through window.kirokuE2E, which this build lacks',
    );
    await expectSessionWas(authedPage, '2 days ago');
    await expectCalendarDates(authedPage, HOME);
    await testInfo.attach('not chosen', {
      body: await authedPage.screenshot(),
      contentType: 'image/png',
    });

    await authedPage.evaluate(() => window.kirokuE2E?.setDayStartHour(6));
    await expectSessionWas(authedPage, 'Yesterday');
    await expectDaysFromSix(authedPage, HOME);
    await testInfo.attach('from 06:00', {
      body: await authedPage.screenshot(),
      contentType: 'image/png',
    });
    await expect.poll(() => hourWrites().length).toBe(1);
    expect(JSON.stringify(hourWrites()[0].body)).toContain(
      '"day_start_hour":6',
    );
    expect(
      (await readPersistedOnyxValue(authedPage, 'preferences'))?.day_start_hour,
    ).toBe(6);

    // Midnight is a choice too, and puts everything back.
    await authedPage.evaluate(() => window.kirokuE2E?.setDayStartHour(0));
    await expectSessionWas(authedPage, '2 days ago');
    await expectCalendarDates(authedPage, HOME);

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('takes the hour back when the server refuses it', async ({
    authedPage,
  }) => {
    const {hourWrites} = await openHome(
      authedPage,
      {isOn: true, dayStartHour: null},
      400,
    );
    test.skip(
      !(await hasE2EHooks(authedPage)),
      'the hour is chosen through window.kirokuE2E, which this build lacks',
    );
    await expectCalendarDates(authedPage, HOME);

    await authedPage.evaluate(() => window.kirokuE2E?.setDayStartHour(6));
    await expect.poll(() => hourWrites().length).toBe(1);
    await expect
      .poll(
        async () =>
          (await readPersistedOnyxValue(authedPage, 'preferences'))
            ?.day_start_hour ?? null,
      )
      .toBeNull();
    await expectCalendarDates(authedPage, HOME);
  });

  test("shows a friend's sessions on the friend's days", async ({
    authedPage,
  }, testInfo) => {
    const errors = trackErrors(authedPage);
    // The friend's day starts at 06:00, and the user's own at midnight.
    await openHome(authedPage, {
      isOn: true,
      dayStartHour: 0,
      friendDayStartHour: 6,
    });
    await expectCalendarDates(authedPage, HOME);

    await authedPage.goto(`/profile/${FRIEND}`);
    await expectDaysFromSix(authedPage, 'Profile Screen');
    await testInfo.attach('friend', {
      body: await authedPage.screenshot(),
      contentType: 'image/png',
    });

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('changes nothing with the flag off, whatever is stored', async ({
    authedPage,
  }) => {
    await openHome(authedPage, {
      isOn: false,
      dayStartHour: 6,
      friendDayStartHour: 6,
    });
    await expectCalendarDates(authedPage, HOME);

    await authedPage.goto(`/profile/${FRIEND}`);
    await expectCalendarDates(authedPage, 'Profile Screen');
  });
});
