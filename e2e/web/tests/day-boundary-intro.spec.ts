import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {trackErrors} from '../fixtures/consoleErrors';
import {keepDayBoundaryIntro} from '../fixtures/devGates';
import {
  forgetPersistedOnyxValues,
  overrideRemoteFeatureFlags,
  readPersistedFeatureFlags,
  readPersistedOnyxValue,
} from '../fixtures/featureFlags';
import {DayBoundaryPage} from '../pages/DayBoundaryPage';
import {DayOverviewPage} from '../pages/DayOverviewPage';
import {HomePage} from '../pages/HomePage';
import {TabNav} from '../pages/TabNav';

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

/**
 * The hour a day starts at (docs/day-boundary.md): the popup over Home, the
 * settings row, and what both do to the calendar. Every case sets the flags and
 * makes up the user's sessions in the answers this page gets. Every write is
 * answered here, the chosen hour included, which later app-open answers carry as
 * a server would. So the shared account is never changed.
 */
const TIMEZONE = 'Europe/Prague';
const FLAGS = {
  DAY_BOUNDARY: true,
  SESSION_FEED: false,
  FRIEND_SUGGESTIONS: false,
  NOTIFICATION_BELL: false,
};

/** The popup waits a second on Home. This long after, it isn't coming. */
const POPUP_WAIT = 2500;

test.use({timezoneId: TIMEZONE});

const HOUR = 60 * 60 * 1000;

/** The fields of a moment on the clock in `TIMEZONE`. */
function clockParts(timestamp: number): Record<string, number> {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(timestamp);
  return Object.fromEntries(
    parts.map(({type, value}) => [type, Number(value)]),
  );
}

/**
 * The days of the case are in last month: all past, inside what app open
 * delivers, and one press of the calendar's arrow away. So nothing here depends
 * on the day or the hour of the run.
 */
const today = clockParts(Date.now());
const lastMonth = new Date(Date.UTC(today.year, today.month - 2, 1));
const YEAR = lastMonth.getUTCFullYear();
const MONTH = lastMonth.getUTCMonth();
const MONTH_NAME = lastMonth.toLocaleString('en-US', {
  month: 'long',
  timeZone: 'UTC',
});

/** The second Friday of that month, which is between the 8th and the 14th. */
const FRIDAY =
  8 + ((5 - new Date(Date.UTC(YEAR, MONTH, 8)).getUTCDay() + 7) % 7);
const SATURDAY = FRIDAY + 1;
const WEDNESDAY = FRIDAY - 2;
/** A week after `SATURDAY`, for the entry added by date. */
const ENTRY_SATURDAY = FRIDAY + 8;

const DAYS_IN_MONTH = new Date(Date.UTC(YEAR, MONTH + 1, 0)).getUTCDate();

const dateString = (day: number) =>
  `${YEAR}-${String(MONTH + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** When the clocks in `TIMEZONE` show this time. */
function at(day: number, hour: number, minute = 0): number {
  const asUTC = Date.UTC(YEAR, MONTH, day, hour, minute);
  const shown = clockParts(asUTC);
  const offset =
    Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute) -
    asUTC;
  return asUTC - offset;
}

/** A session logged live, or with `edit` one added for a date. */
function makeSession(
  start: number,
  end: number,
  beers: number,
  type: 'live' | 'edit' = 'live',
) {
  return {
    start_time: start,
    end_time: end,
    timezone: TIMEZONE,
    type,
    blackout: false,
    note: '',
    drinks: {[start]: {beer: beers}},
  };
}

const SESSIONS = {
  'day-spec-wednesday': makeSession(at(WEDNESDAY, 19), at(WEDNESDAY, 21), 3),
  'day-spec-friday': makeSession(at(FRIDAY, 20, 30), at(FRIDAY, 23, 40), 5),
  'day-spec-night': makeSession(at(SATURDAY, 1, 30), at(SATURDAY, 3), 2),
  'day-spec-entry': makeSession(
    at(ENTRY_SATURDAY, 0),
    at(ENTRY_SATURDAY, 0),
    4,
    'edit',
  ),
};

/**
 * An entry for the date the 01:30 session started on. By their starts it's the
 * older of the two, by their days the newer once that session is Friday's.
 */
const SAME_DATE_ENTRY = {
  'day-spec-same-date': makeSession(
    at(SATURDAY, 0),
    at(SATURDAY, 0),
    1,
    'edit',
  ),
};

type World = {
  /** The hour the stand-in server holds, `undefined` while none is chosen. */
  storedHour: number | undefined;
  /** When one more session started, in the case that has one. */
  runningSince: number | undefined;
  /** Whether that one is still going. */
  isSessionRunning: boolean;
  /** Sessions only this case has. */
  extraSessions: Record<string, unknown>;
};

/** The sessions above, and for the case about it one more, running or ended. */
function sessionsOf(world: World): Record<string, unknown> {
  const start = world.runningSince;
  const sessions = {...SESSIONS, ...world.extraSessions};
  if (start === undefined) {
    return sessions;
  }
  return {
    ...sessions,
    'day-spec-running': world.isSessionRunning
      ? {...makeSession(start, start, 1), ongoing: true}
      : makeSession(start, start + HOUR / 2, 1),
  };
}

type UserEntries = Record<string, Record<string, unknown> | null>;

/** The app-open answer for this user with the sessions above and no friends. */
function withWorld(
  updates: OnyxUpdate[],
  uid: string,
  world: World,
): OnyxUpdate[] {
  const sessions = sessionsOf(world);
  let hasSessions = false;
  const result = updates.map(update => {
    if (update.key === 'preferences' && update.value) {
      const {day_start_hour: ignored, ...preferences} = update.value as Record<
        string,
        unknown
      >;
      return {...update, value: preferences};
    }
    if (update.key === 'userDataList' && update.value) {
      const users = Object.entries(update.value as UserEntries).map(
        ([userID, data]) => [
          userID,
          userID === uid && data
            ? {
                ...data,
                friends: null,
                earliest_session_at: at(WEDNESDAY, 19) - HOUR,
              }
            : data,
        ],
      );
      return {...update, value: Object.fromEntries(users) as UserEntries};
    }
    if (update.key === 'cachedDrinkingSessions' && update.value) {
      const byUser = update.value as UserEntries;
      if (!byUser[uid]) {
        return update;
      }
      hasSessions = true;
      return {...update, value: {...byUser, [uid]: sessions}};
    }
    return update;
  });
  if (!hasSessions) {
    result.push({
      onyxMethod: 'merge',
      key: 'cachedDrinkingSessions',
      value: {[uid]: sessions},
    });
  }
  result.push({
    onyxMethod: 'merge',
    key: 'preferences',
    value: {
      locale: 'en',
      feed_intro_seen_at: 1000,
      drinks_to_units: {beer: 1},
      ...(world.storedHour === undefined
        ? {}
        : {day_start_hour: world.storedHour}),
    },
  });
  result.push({onyxMethod: 'set', key: 'nvp_preferredLocale', value: 'en'});
  return result;
}

/** The signed-in user, from the record Firebase keeps in the browser. */
async function readUid(page: Page): Promise<string> {
  const uid = await page.evaluate(
    () =>
      new Promise<string | undefined>((resolve, reject) => {
        const open = indexedDB.open('firebaseLocalStorageDb');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result
            .transaction('firebaseLocalStorage', 'readonly')
            .objectStore('firebaseLocalStorage')
            .getAll();
          all.onerror = () => reject(all.error);
          all.onsuccess = () => {
            const records = all.result as Array<{value?: {uid?: string}}>;
            resolve(records.find(record => record.value?.uid)?.value?.uid);
          };
        };
      }),
  );
  if (!uid) {
    throw new Error('No signed-in user in the page');
  }
  return uid;
}

/**
 * What the app may have stored since the signing in and mustn't start from: the
 * account's sessions and hour, a closed popup, and the dev config's flags.
 */
const FORGOTTEN_KEYS = [
  'cachedDrinkingSessions',
  'sessionsLoadedFrom',
  'sessionsHistoryBaseline',
  'ongoingSessionData',
  'preferences',
  'dayBoundaryIntroClosed',
  'config',
];

type OpenOptions = {
  storedHour?: number;
  isSessionRunning?: boolean;
  extraSessions?: Record<string, unknown>;
  flags?: Record<string, boolean>;
};

async function openHome(
  page: Page,
  {
    storedHour,
    isSessionRunning = false,
    extraSessions = {},
    flags = FLAGS,
  }: OpenOptions = {},
) {
  const world: World = {
    storedHour,
    isSessionRunning,
    extraSessions,
    runningSince: isSessionRunning ? Date.now() - HOUR : undefined,
  };
  /** The hour of every write that carried one, in order. */
  const hourWrites: unknown[] = [];

  keepDayBoundaryIntro(page);
  // Firebase has a `/v1/` of its own on another host, and signs the user in
  // with it. App open goes on to the route added below.
  await page.route(
    url =>
      url.hostname.endsWith('kiroku.cz') && url.pathname.startsWith('/v1/'),
    async route => {
      const request = route.request();
      const {pathname} = new URL(request.url());
      if (request.method() === 'OPTIONS') {
        await route.fallback();
        return;
      }
      if (request.method() !== 'GET') {
        if (pathname === '/v1/preferences') {
          const body = (request.postDataJSON() ?? {}) as Record<
            string,
            unknown
          >;
          if ('day_start_hour' in body) {
            hourWrites.push(body.day_start_hour);
            world.storedHour = Number(body.day_start_hour);
          }
        }
        await route.fulfill({json: {jsonCode: 200, onyxData: []}});
        return;
      }
      const owner = /\/v1\/users\/([^/]+)\/sessions$/.exec(pathname)?.[1];
      if (owner) {
        await route.fulfill({
          json: {
            jsonCode: 200,
            onyxData: [
              {
                onyxMethod: 'merge',
                key: 'cachedDrinkingSessions',
                value: {[owner]: sessionsOf(world)},
              },
            ],
            sessionsPage: {nextCursor: null, count: 0},
          },
        });
        return;
      }
      await route.fallback();
    },
  );

  await forgetPersistedOnyxValues(page, FORGOTTEN_KEYS);
  // Still on the blank page of the app's origin that the line above used.
  const uid = await readUid(page);
  // Added last, so it's the one that answers app open.
  const appOpen = await overrideRemoteFeatureFlags(page, flags, {
    transformOnyxData: updates => withWorld(updates, uid, world),
  });
  const homePage = new HomePage(page);
  const dayPage = new DayBoundaryPage(page);
  await homePage.goto();

  /** Load the app again, and wait until it has what app open said. */
  const reload = async () => {
    const answered = appOpen.nextAppOpen();
    await page.reload();
    await homePage.waitUntilVisible();
    await answered;
  };

  return {world, hourWrites, homePage, dayPage, reload, flags};
}

/**
 * The popup isn't there, once Home has had every reason to show it: the app has
 * stored the flags of its app open and drawn the calendar, and the popup's
 * second on Home is well past.
 */
async function expectNoPopup(
  page: Page,
  {homePage, dayPage, flags}: Awaited<ReturnType<typeof openHome>>,
) {
  await expect.poll(() => readPersistedFeatureFlags(page)).toEqual(flags);
  await expect(homePage.calendarDays().first()).toBeVisible();
  await page.waitForTimeout(POPUP_WAIT);
  await expect(dayPage.intro()).toHaveCount(0);
}

/** A day of the calendar holds this many units, or none at all. */
async function expectDay(
  dayPage: DayBoundaryPage,
  day: number,
  units?: number,
) {
  await dayPage.showMonth(dateString(day));
  await expect(dayPage.day(dateString(day))).toHaveText(
    new RegExp(`^${day}\\s*${units ?? ''}$`),
  );
  await expect(dayPage.dayWithSessions(dateString(day))).toHaveCount(
    units === undefined ? 0 : 1,
  );
}

/** The calendar with a day that starts at midnight. */
async function expectMidnightCalendar(dayPage: DayBoundaryPage) {
  await expectDay(dayPage, FRIDAY, 5);
  await expectDay(dayPage, SATURDAY, 2);
  await expectDay(dayPage, ENTRY_SATURDAY, 4);
}

/** With a later start, the 01:30 session counts on Friday. The entry stays. */
async function expectMovedCalendar(dayPage: DayBoundaryPage) {
  await expectDay(dayPage, FRIDAY, 7);
  await expectDay(dayPage, SATURDAY);
  await expectDay(dayPage, ENTRY_SATURDAY, 4);
}

const LATEST = new RegExp(
  `Latest: Saturday ${SATURDAY} ${MONTH_NAME}( ${YEAR})?, 01:30\\.`,
);

/**
 * What a day opens and what's on the cards there: the sessions from the top of
 * the screen down, then those a search for each of the two dates finds.
 */
async function expectList(
  page: Page,
  {
    order,
    nightDay,
    onFriday,
    onSaturday,
  }: {
    order: string[];
    /** The day on the card of the 01:30 session. */
    nightDay: number;
    onFriday: string[];
    onSaturday: string[];
  },
) {
  const overview = new DayOverviewPage(page);
  const month = MONTH_NAME.slice(0, 3);
  const cardIDs = async () => {
    const cards = await overview
      .screen()
      .getByTestId(/^session-feed-card-/)
      .evaluateAll(elements =>
        elements.map(element => ({
          id: element.getAttribute('data-testid') ?? '',
          top: element.getBoundingClientRect().top,
        })),
      );
    return cards
      .sort((a, b) => a.top - b.top)
      .map(({id}) => id.replace('session-feed-card-day-spec-', ''));
  };

  await overview.openDay(dateString(SATURDAY));
  // The name is Friday's at both hours. The date is what moves.
  await expect(overview.sessionTile('day-spec-night')).toHaveAccessibleName(
    new RegExp(`Friday night, ${month} ${nightDay},`),
  );
  await expect.poll(cardIDs).toEqual(expect.arrayContaining(order));
  expect((await cardIDs()).filter(id => order.includes(id))).toEqual(order);

  await overview.searchField().fill(`${FRIDAY} ${MONTH_NAME}`);
  await expect.poll(cardIDs).toEqual(onFriday);
  await overview.searchField().fill(`${SATURDAY} ${MONTH_NAME}`);
  await expect.poll(cardIDs).toEqual(onSaturday);

  await page.goBack();
  await expect(overview.screen()).toBeHidden();
}

/** Last month in Statistics, which stays there while other tabs are open. */
async function expectStatistics(
  page: Page,
  {heaviestDay, dryDays}: {heaviestDay: number; dryDays: number},
) {
  const tabs = new TabNav(page);
  const screen = tabs.tabScreen('Statistics');
  await tabs.open('Statistics');
  await expect(screen.getByLabel('Sessions', {exact: true})).toBeVisible();
  if (!(await screen.getByText(MONTH_NAME).first().isVisible())) {
    await screen.getByRole('button', {name: 'Previous period'}).click();
  }
  await expect(screen.getByLabel('Heaviest day')).toContainText(
    new RegExp(`${heaviestDay}\\s*units`),
  );
  await expect(screen.getByLabel('Alcohol-free days')).toContainText(
    new RegExp(`${dryDays}\\s*/${DAYS_IN_MONTH}`),
  );
  await tabs.open('Home');
}

test.describe('day boundary popup', () => {
  test('asks once, and moves the night to the day before', async ({
    authedPage: page,
  }) => {
    const errors = trackErrors(page);
    const app = await openHome(page);
    const {dayPage, hourWrites, reload} = app;

    await expect(dayPage.intro()).toBeVisible();
    // Nothing is chosen yet, so both days are still there behind it.
    await expectMidnightCalendar(dayPage);
    await expect(dayPage.preview()).toBeVisible();
    await expect(dayPage.hour()).toContainText('06:00');
    // The number shows that the whole history is in, and only one moves.
    await expect(dayPage.effect()).toContainText(
      '1 of your sessions moves to the day before.',
    );
    await expect(dayPage.effect()).toContainText(LATEST);
    await expect(dayPage.introConfirm()).toContainText('Start my day at 06:00');
    expect(hourWrites).toEqual([]);

    await dayPage.introConfirm().click();
    await expect(dayPage.intro()).toBeHidden();
    await expect.poll(() => hourWrites).toEqual([6]);
    await expectMovedCalendar(dayPage);

    await reload();
    await expectNoPopup(page, app);
    await expectMovedCalendar(dayPage);
    expect(hourWrites).toEqual([6]);
    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('can be set back to midnight in Preferences', async ({
    authedPage: page,
  }) => {
    const errors = trackErrors(page);
    const app = await openHome(page, {storedHour: 6});
    const {dayPage, hourWrites, reload} = app;

    await expectNoPopup(page, app);
    await expectMovedCalendar(dayPage);

    await dayPage.openPreferences();
    await expect(dayPage.settingsRow()).toContainText('Start of the day');
    await expect(dayPage.settingsRow()).toContainText('06:00');
    await dayPage.settingsRow().click();
    await expect(dayPage.hour()).toContainText('06:00');
    await expect(dayPage.effect()).toContainText('Nothing changes.');
    for (let hour = 5; hour >= 0; hour -= 1) {
      await dayPage.earlierButton().click();
      await expect(dayPage.hour()).toContainText(`0${hour}:00`);
    }
    await expect(dayPage.effect()).toContainText(
      '1 of your sessions moves to the day after.',
    );
    expect(hourWrites).toEqual([]);

    await dayPage.settingsSave().click();
    await expect.poll(() => hourWrites).toEqual([0]);
    await expect(dayPage.settingsRow()).toContainText('00:00');

    // Back through Settings to Home, with no load in between.
    await page.goBack();
    await new TabNav(page).open('Home');
    await expectMidnightCalendar(dayPage);

    // Midnight is a choice like any other, so the popup stays away.
    await reload();
    await expectNoPopup(page, app);
    await expectMidnightCalendar(dayPage);
    expect(hourWrites).toEqual([0]);
    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('is followed by the list, its search and the statistics', async ({
    authedPage: page,
  }) => {
    const errors = trackErrors(page);
    const {dayPage, hourWrites} = await openHome(page, {
      extraSessions: SAME_DATE_ENTRY,
      flags: {...FLAGS, SESSION_FEED: true},
    });

    await dayPage.introConfirm().click();
    await expect(dayPage.intro()).toBeHidden();
    await expectDay(dayPage, FRIDAY, 7);
    await expectDay(dayPage, SATURDAY, 1);
    await expectList(page, {
      order: ['same-date', 'night', 'friday', 'wednesday'],
      nightDay: FRIDAY,
      onFriday: ['night', 'friday'],
      onSaturday: ['same-date'],
    });
    // Wednesday, Friday, the Saturday of the entry and the one a week later.
    await expectStatistics(page, {
      heaviestDay: 7,
      dryDays: DAYS_IN_MONTH - 4,
    });

    // Everything is up and stays up while the hour goes back to midnight.
    await dayPage.openPreferences();
    await dayPage.settingsRow().click();
    for (let hour = 5; hour >= 0; hour -= 1) {
      await dayPage.earlierButton().click();
    }
    await dayPage.settingsSave().click();
    await expect.poll(() => hourWrites).toEqual([6, 0]);
    await page.goBack();
    await expectStatistics(page, {
      heaviestDay: 5,
      dryDays: DAYS_IN_MONTH - 4,
    });
    await expectDay(dayPage, FRIDAY, 5);
    await expectDay(dayPage, SATURDAY, 3);
    await expectList(page, {
      order: ['night', 'same-date', 'friday', 'wednesday'],
      nightDay: SATURDAY,
      onFriday: ['friday'],
      onSaturday: ['night', 'same-date'],
    });
    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('is closed by the cross without a choice', async ({
    authedPage: page,
  }) => {
    const app = await openHome(page);
    const {dayPage, hourWrites, reload} = app;

    await dayPage.introClose().click();
    await expect(dayPage.intro()).toBeHidden();
    await expectMidnightCalendar(dayPage);
    // Kept on the device, which is what the reload below goes by.
    await expect
      .poll(() => readPersistedOnyxValue(page, 'dayBoundaryIntroClosed'))
      .toMatchObject({count: 1});

    await reload();
    await expectNoPopup(page, app);
    await expectMidnightCalendar(dayPage);
    expect(hourWrites).toEqual([]);
  });

  test('waits while a session is running', async ({authedPage: page}) => {
    const app = await openHome(page, {isSessionRunning: true});
    const {dayPage, homePage, world, reload} = app;

    await expect(homePage.liveSessionCard()).toBeVisible();
    await expectNoPopup(page, app);

    // The same browser shows it once the session has ended, so it was the
    // session that kept it away.
    world.isSessionRunning = false;
    await reload();
    await expect(homePage.liveSessionCard()).toBeHidden();
    await expect(dayPage.intro()).toBeVisible();
  });

  test('is nowhere with the flag off', async ({authedPage: page}) => {
    const app = await openHome(page, {
      flags: {...FLAGS, DAY_BOUNDARY: false},
    });
    const {dayPage, hourWrites} = app;

    await expectNoPopup(page, app);
    await expectMidnightCalendar(dayPage);

    await dayPage.openPreferences();
    // A row that is always there, so the list has been drawn.
    await expect(
      dayPage.preferencesScreen().getByRole('menuitem', {name: /Theme/}),
    ).toBeVisible();
    await expect(dayPage.settingsRow()).toHaveCount(0);
    expect(hourWrites).toEqual([]);
  });
});
