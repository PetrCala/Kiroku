import type {Locator, Page, Route} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {trackErrors} from '../fixtures/consoleErrors';
import {overrideRemoteFeatureFlags} from '../fixtures/featureFlags';
import {HomePage} from '../pages/HomePage';
import {TabNav} from '../pages/TabNav';

/**
 * The new Statistics screen (docs/statistics.md, flag `NEW_STATISTICS`) on a
 * made-up history: every figure below follows from `getHistory`. Nothing is
 * written anywhere. The sessions, the flag and the settings the figures depend
 * on are put into the API's answers, and every write is answered here.
 */

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

type Session = {
  type: 'live' | 'edit';
  start_time: number;
  end_time: number;
  ongoing: false;
  timezone: string;
  blackout: false;
  note: '';
  drinks: Record<string, Record<string, number>>;
};

const TIMEZONE = 'Europe/Prague';
/** Firebase's own hosts, whose paths also hold `/v1/`. */
const AUTH_HOSTS = [
  'securetoken.googleapis.com',
  'identitytoolkit.googleapis.com',
];
const CANVASKIT_WASM = /\/canvaskit\.wasm(\?|$)/;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** Today's year and month where the user lives. */
function getThisMonth(): {year: number; month: number} {
  const [year, month] = new Intl.DateTimeFormat('en-CA', {timeZone: TIMEZONE})
    .format(new Date())
    .split('-')
    .map(Number);
  return {year, month: month - 1};
}

/**
 * A minute ago, unless that was yesterday where the user lives: in the first
 * minute of a month today's session would count in the month before.
 */
function getMomentToday(): number {
  const now = Date.now();
  const [hours, minutes, seconds] = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    timeStyle: 'medium',
  })
    .format(now)
    .split(':')
    .map(Number);
  const sinceMidnight = ((hours * 60 + minutes) * 60 + seconds) * 1000;
  return now - Math.min(60_000, sinceMidnight);
}

/** The name of the month so many months back, and its number of days. */
function getMonth(monthsBack: number) {
  const {year, month} = getThisMonth();
  const first = new Date(Date.UTC(year, month - monthsBack, 1));
  return {
    name: MONTHS[first.getUTCMonth()],
    year: first.getUTCFullYear(),
    dayCount: new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
    ).getUTCDate(),
    isThisYear: first.getUTCFullYear() === year,
  };
}

/** "November", or "November 2025" for another year, as the sentences write it. */
function inSentence(monthsBack: number): string {
  const {name, year, isThisYear} = getMonth(monthsBack);
  return isThisYear ? name : `${name} ${year}`;
}

/**
 * Two units today, ten last month (7 beers and a wine on the 6th, 2 beers on
 * the 5th), four the month before, and twenty a year before last month.
 */
function getHistory(): Record<string, Session> {
  const {year, month} = getThisMonth();
  const at = (monthsBack: number, day: number) =>
    Date.UTC(year, month - monthsBack, day, 18);
  const session = (start: number, drinks: Record<string, number>): Session => ({
    type: 'edit',
    start_time: start,
    end_time: start,
    ongoing: false,
    timezone: TIMEZONE,
    blackout: false,
    note: '',
    drinks: {[start]: drinks},
  });
  return {
    'statistics-spec-today': session(getMomentToday(), {beer: 2}),
    'statistics-spec-last-5': session(at(1, 5), {beer: 2}),
    'statistics-spec-last-6': session(at(1, 6), {beer: 7, wine: 1}),
    'statistics-spec-before': session(at(2, 10), {beer: 4}),
    'statistics-spec-year': session(at(13, 5), {wine: 20}),
    'statistics-spec-first': session(at(26, 1), {beer: 1}),
  };
}

/**
 * The account's own data with the history and the settings of this spec. The
 * history comes in from outside, because two answers bring it and the app
 * merges them: built twice, today's drinks would have two times and count twice.
 */
function withHistory(
  updates: OnyxUpdate[],
  history: Record<string, Session>,
): OnyxUpdate[] {
  const shaped = updates.map(update => {
    const value = update.value as Record<string, unknown> | null;
    if (!value) {
      return update;
    }
    const forEachUser = (change: (data: unknown) => unknown) => ({
      ...update,
      value: Object.fromEntries(
        Object.entries(value).map(([uid, data]) => [uid, change(data)]),
      ),
    });
    switch (update.key) {
      case 'cachedDrinkingSessions':
        return forEachUser(sessions => (sessions === null ? null : history));
      case 'userDataList':
        return forEachUser(data => ({
          ...(data as Record<string, unknown>),
          friends: null,
          timezone: {automatic: false, selected: TIMEZONE},
          earliest_session_at: history['statistics-spec-first'].start_time,
        }));
      case 'preferences':
        return {
          ...update,
          value: {
            ...value,
            first_day_of_week: 'Monday',
            units_to_colors: {yellow: 5, orange: 10},
            drinks_to_units: {
              small_beer: 0.5,
              beer: 1,
              wine: 1,
              weak_shot: 0.5,
              strong_shot: 1,
              cocktail: 1.5,
              other: 1,
            },
          },
        };
      default:
        return update;
    }
  });
  return [
    ...shaped.filter(({key}) => key !== 'nvp_preferredLocale'),
    {onyxMethod: 'set', key: 'nvp_preferredLocale', value: 'en'},
  ];
}

/**
 * The signed-in state the suite reuses can hold the account's own history and
 * the last chosen period. Without them the app reads both anew.
 */
async function forgetStoredHistory(page: Page): Promise<void> {
  const blank = '**/e2e-blank';
  await page.route(blank, route =>
    route.fulfill({contentType: 'text/html', body: '<!doctype html>'}),
  );
  await page.goto('/e2e-blank');
  await page.evaluate(async () => {
    const databases = await indexedDB.databases();
    if (!databases.some(({name}) => name === 'OnyxDB')) {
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
        const store = transaction.objectStore('keyvaluepairs');
        [
          'cachedDrinkingSessions',
          'sessionsLoadedFrom',
          'sessionsHistoryBaseline',
          'statisticsFilters',
        ].forEach(key => store.delete(key));
        transaction.oncomplete = () => {
          open.result.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  });
  await page.unroute(blank);
}

async function serveHistory(page: Page): Promise<void> {
  const history = getHistory();
  await overrideRemoteFeatureFlags(
    page,
    {NEW_STATISTICS: true},
    {transformOnyxData: updates => withHistory(updates, history)},
  );
  const isApi = (url: URL) =>
    !AUTH_HOSTS.includes(url.hostname) && url.pathname.includes('/v1/');
  await page.route(isApi, async (route: Route) => {
    const request = route.request();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      await route.fallback();
      return;
    }
    await route.fulfill({json: {jsonCode: 200, onyxData: []}});
  });
  await page.route(
    url => /\/v1\/users\/[^/]+\/sessions$/.test(url.pathname),
    async route => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      const url = new URL(route.request().url());
      const uid = url.pathname.split('/').at(-2) ?? '';
      const isPage = url.searchParams.has('limit');
      await route.fulfill({
        json: {
          jsonCode: 200,
          onyxData: [
            {
              onyxMethod: 'merge',
              key: 'cachedDrinkingSessions',
              value: {[uid]: history},
            },
          ],
          ...(isPage ? {sessionsPage: {nextCursor: null, count: 6}} : {}),
        },
      });
    },
  );
}

/** Press the middle of a bar's column. The grid labels take a little on the right. */
async function pressBar(chart: Locator, index: number, count: number) {
  await chart.scrollIntoViewIfNeeded();
  const box = await chart.boundingBox();
  if (!box) {
    throw new Error('The chart is not on screen');
  }
  const gridLabelsWidth = 16;
  await chart.click({
    position: {
      x: ((box.width - gridLabelsWidth) / count) * (index + 0.5),
      y: box.height / 2,
    },
  });
}

test('statistics of a made-up history', async ({authedPage: page}) => {
  const errors = trackErrors(page);
  const canvasKit: string[] = [];
  page.on('request', request => {
    if (CANVASKIT_WASM.test(request.url())) {
      canvasKit.push(request.url());
    }
  });
  await serveHistory(page);
  await forgetStoredHistory(page);
  const homePage = new HomePage(page);
  await homePage.goto();
  await expect(homePage.screen()).toBeVisible();
  await new TabNav(page).open('Statistics');

  const statistics = page.getByTestId('Statistics Screen');
  const total = page.getByTestId('statistics-units-total');
  const sentence = page.getByTestId('statistics-units-sentence');
  const periodName = page.getByTestId('statistics-period-name');
  const chart = page.getByTestId('statistics-units-chart');
  const last = getMonth(1);
  const before = getMonth(2);

  await test.step('this month and the one before it', async () => {
    const current = getMonth(0);
    await expect(periodName).toHaveText(`${current.name} ${current.year}`);
    await expect(total).toHaveText('2 units');
    // Nothing after the current month. The button says so with its looks only:
    // on the web a disabled Pressable carries no `aria-disabled`.
    await statistics.getByRole('button', {name: 'Next', exact: true}).click();
    await expect(periodName).toHaveText(`${current.name} ${current.year}`);
    await statistics
      .getByRole('button', {name: 'Previous', exact: true})
      .click();
    await expect(periodName).toHaveText(`${last.name} ${last.year}`);
    await expect(total).toHaveText('10 units');
    await expect(sentence).toHaveText(`6 more than in ${inSentence(2)} (4)`);
    const addsUp = page.getByTestId('statistics-adds-up-card');
    await expect(addsUp).toContainText('2days with drinks1 more');
    await expect(addsUp).toContainText('5units a day1 more');
  });

  await test.step('the same month a year earlier', async () => {
    await page.getByTestId('statistics-switch-comparison').click();
    await expect(sentence).toHaveText(
      `10 fewer than in ${inSentence(13)} (20)`,
    );
    await page.getByTestId('statistics-switch-comparison').click();
    await expect(sentence).toHaveText(`6 more than in ${inSentence(2)} (4)`);
  });

  await test.step('a bar and its sessions', async () => {
    await pressBar(chart, 5, last.dayCount);
    const selected = page.getByTestId('statistics-units-selected');
    await expect(selected).toContainText(` 6 ${last.name.slice(0, 3)}`);
    await expect(selected).toContainText('8 units');
    await expect(selected).toContainText('5 to 10 units');
    await page.getByTestId('statistics-units-sessions-link').click();
    const sheet = page.getByTestId('statistics-sessions-sheet');
    await expect(sheet).toContainText('1 session, 8 units');
    await sheet.getByRole('button', {name: 'Close'}).last().click();
    await expect(sheet).toBeHidden();
    await pressBar(chart, 5, last.dayCount);
    await expect(selected).toBeHidden();
  });

  await test.step('stepping with the keyboard', async () => {
    await chart.focus();
    await page.keyboard.press('ArrowRight');
    await expect(chart).toHaveAttribute(
      'aria-valuetext',
      new RegExp(`1 ${last.name.slice(0, 3)}.*, 0 units, Alcohol-free`),
    );
    await page.keyboard.press('Escape');
  });

  await test.step('one drink by itself', async () => {
    await page.getByTestId('statistics-drink-beer').click();
    const sheet = page.getByTestId('statistics-drink-sheet');
    await expect(sheet).toContainText('9 drinks, 9 units');
    await sheet.getByRole('button', {name: 'Close'}).last().click();
    await expect(sheet).toBeHidden();
  });

  await test.step('the list of periods', async () => {
    await page.getByTestId('statistics-open-period-list').click();
    const sheet = page.getByTestId('statistics-periods-sheet');
    await expect(sheet.getByTestId('statistics-period-row-1')).toContainText(
      '10 units',
    );
    await sheet.getByTestId('statistics-period-row-2').click();
    await expect(sheet).toBeHidden();
    await expect(periodName).toHaveText(`${before.name} ${before.year}`);
    await expect(total).toHaveText('4 units');
  });

  await test.step('the whole history', async () => {
    await page.getByTestId('statistics-period-tab-all').click();
    await expect(total).toHaveText('37 units');
    await expect(page.getByTestId('statistics-switch-comparison')).toHaveCount(
      0,
    );
  });

  expect(canvasKit).toEqual([]);
  expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
    [],
  );
});
