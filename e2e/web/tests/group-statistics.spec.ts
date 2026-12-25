import type {Locator, Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {reachAuthenticatedApp} from '../fixtures/devGates';
import {readPersistedFeatureFlags} from '../fixtures/featureFlags';
import {emptyWorld, FakeGroupsApi, FLAGS, ME} from '../fixtures/groups';
import type {GroupHistory, StatisticsDay, World} from '../fixtures/groups';
import {
  ADAM,
  BARA,
  buildGroup,
  buildMonths,
  FRIENDS,
  GROUP_ID,
  KUBA,
  PEOPLE,
  TERKA,
} from '../fixtures/groupWorlds';
import {GroupsPage} from '../pages/GroupsPage';

/**
 * Comparing statistics in a group (docs/group-statistics.md). The server is the
 * same stand-in as in `groups.spec.ts`: nothing is written anywhere, and the
 * specs don't need a kiroku-api that has the routes.
 *
 * The last day that counts comes with the server's answer, so these run on any
 * date as if it were 25 December 2026. Every figure below was added up by hand
 * from the days in `HISTORY`.
 */

/** The user's own, so that the account's settings don't matter. */
const UNITS = {
  small_beer: 0.5,
  beer: 1,
  wine: 1.5,
  cocktail: 1.5,
  weak_shot: 0.5,
  strong_shot: 1,
  other: 1,
};

function had(drinks: Record<string, number>, sessions = 1): StatisticsDay {
  return {sessions, drinks};
}

/**
 * Everybody but Bára has logged since before 2025, so any period of 2025 and
 * 2026 can be compared. Days up to 24 December, with those up to the 24th of the
 * month before, or up to 24 December 2025, in brackets:
 *
 * |                     | You          | Kuba         | Bára (since 12 Dec) |
 * | December, days with | 3 (Nov 2)    | 2 (Nov 1)    | 2                   |
 * | alcohol-free        | 21 (22)      | 22 (23)      | 11 of 13            |
 * | units               | 5 (10)       | 9 (8)        | 6                   |
 * | sessions            | 4 (2)        | 2 (1)        | 2                   |
 * | against Dec 2025    | (1 day, 4 u) | (1 day, 6 u) | none                |
 * | November, all of it | 27 (Oct 28)  | 29 (Oct 30)  | nothing logged      |
 * | units               | 15 (6)       | 8 (2)        |                     |
 * | 2026, units         | 26 (2025: 7) | 19 (6)       | 6                   |
 */
const HISTORY: GroupHistory = {
  until: '2026-12-24',
  people: {
    [ME]: {
      days: {
        '2024-12-31': had({beer: 1}),
        '2025-11-15': had({beer: 3}),
        '2025-12-06': had({beer: 4}),
        // After the 24th, so it's in no comparison with December so far.
        '2025-12-31': had({beer: 8}),
        '2026-10-03': had({beer: 2}),
        '2026-10-10': had({beer: 2}),
        '2026-10-17': had({beer: 2}),
        // 3 + 2 × 1.5 = 6
        '2026-11-07': had({beer: 3, wine: 2}),
        '2026-11-14': had({beer: 4}),
        // After the 24th as well: only in November as a whole.
        '2026-11-28': had({beer: 5}),
        // 2 + 0.5 = 2.5, 1.5 and 1. Of 5 drinks 4 are beer.
        '2026-12-05': had({beer: 2, small_beer: 1}, 2),
        '2026-12-12': had({wine: 1}),
        '2026-12-19': had({beer: 1}),
      },
    },
    [KUBA]: {
      shares: 'amounts',
      days: {
        '2024-12-31': had({beer: 1}),
        '2025-12-13': had({beer: 6}),
        '2026-10-24': had({beer: 2}),
        '2026-11-06': had({beer: 8}),
        // 6 + 2 × 0.5 = 7, and 2. Of 10 drinks 8 are beer.
        '2026-12-04': had({beer: 6, weak_shot: 2}),
        '2026-12-11': had({beer: 2}),
      },
    },
    [TERKA]: {
      shares: 'days',
      days: {
        '2024-12-31': had({beer: 1}),
        '2026-11-20': had({beer: 97}),
        '2026-12-18': had({beer: 98}),
      },
    },
    [BARA]: {
      shares: 'amounts',
      days: {
        '2026-12-12': had({wine: 2}),
        '2026-12-20': had({wine: 2}),
      },
    },
    // Not a friend: a server wouldn't send any of it.
    [ADAM]: {shares: 'amounts', days: {'2026-12-01': had({beer: 99})}},
  },
};

const STATISTICS_FLAGS = {...FLAGS, GROUP_STATISTICS: true};

function world(overrides: Partial<World> = {}): World {
  return emptyWorld({
    flags: STATISTICS_FLAGS,
    friends: FRIENDS,
    people: PEOPLE,
    groups: {[GROUP_ID]: buildGroup()},
    months: {[GROUP_ID]: buildMonths()},
    statistics: {[GROUP_ID]: HISTORY},
    preferences: {drinks_to_units: UNITS},
    ...overrides,
  });
}

/** Boot on Home with the fake in place, then go to the group's page. */
async function openGroup(page: Page, state: World): Promise<FakeGroupsApi> {
  const api = new FakeGroupsApi(state);
  await api.install(page);
  await page.goto('/');
  await reachAuthenticatedApp(page);
  await expect.poll(() => readPersistedFeatureFlags(page)).toEqual(state.flags);
  await page.goto(`/groups/${GROUP_ID}`);
  return api;
}

test.describe('group statistics', () => {
  test('compare everybody, one figure and period at a time', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await openGroup(page, world());
    const screen = groups.id('GroupStatisticsScreen');
    const periodName = screen.getByTestId('statistics-period-name');
    const comparison = screen.getByTestId('statistics-comparison-name');
    const change = groups.id('group-statistics-change');
    const me = groups.id(/^group-statistics-row-/).first();
    const row = (userID: string) => groups.id(`group-statistics-row-${userID}`);
    const figureTab = (figure: string) =>
      groups.id(`group-statistics-figure-${figure}`);
    const periodTab = (kind: string) =>
      groups.id(`statistics-period-tab-${kind}`);

    // No figures before a yes, and nothing asked for either.
    await expect(groups.id('group-statistics-offer')).toContainText(
      'How does everyone compare?',
    );
    await expect(groups.id('group-month-offer')).toHaveCount(0);
    expect(api.callsTo('GET', /\/(statistics|month)/)).toEqual([]);
    await groups.id('group-statistics-accept').click();
    await groups.id('group-statistics-open').click();

    // It opens on this month's alcohol-free days, whoever had how many: the
    // user first and then by name.
    await expect(periodName).toHaveText('December 2026');
    await expect(comparison).toHaveText('vs November');
    await expect(figureTab('freeDays')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(change).toHaveText('1 fewer than at this point in November.');
    await expect(me).toHaveAccessibleName(
      'You: 21 of 24 alcohol-free days by 24 December. By 24 November it was 22.',
    );
    await expect(row(KUBA)).toHaveAccessibleName(
      'Kuba Dvořák: 22 of 24 alcohol-free days by 24 December. By 24 November it was 23.',
    );
    await expect(row(TERKA)).toContainText('23 of 24');
    // Bára's first day with drinks is in it. She has nothing to compare with.
    await expect(row(BARA)).toContainText('since 12 Dec');
    await expect(row(BARA)).toContainText('11 of 13');
    await expect(row(BARA)).not.toContainText('was');
    expect((await groups.statisticsRowIDs()).slice(1)).toEqual([
      BARA,
      KUBA,
      TERKA,
    ]);

    await figureTab('units').click();
    await expect(change).toHaveText('5 fewer than at this point in November.');
    await expect(me).toHaveAccessibleName(
      'You: 5 units by 24 December. By 24 November it was 10.',
    );
    await expect(row(KUBA)).toContainText('was 8');
    await expect(groups.id(`group-statistics-now-${KUBA}`)).toHaveText('9');
    await expect(groups.id(`group-statistics-now-${BARA}`)).toHaveText('6');
    await expect(row(TERKA)).toHaveAccessibleName(
      `${PEOPLE[TERKA].name}: Compares days only.`,
    );
    await expect(groups.id('group-statistics-note')).toContainText(
      'counted in your units',
    );

    // One back, where November counts to its end. It was read ahead.
    const readCount = () => api.callsTo('GET', /\/statistics/).length;
    const readsBefore = readCount();
    await screen.getByRole('button', {name: 'Previous'}).click();
    await expect(periodName).toHaveText('November 2026');
    await expect(comparison).toHaveText('vs October');
    await expect(change).toHaveText('9 more than in October.');
    await expect(me).toHaveAccessibleName(
      'You: 15 units in November. In October it was 6.',
    );
    await expect(groups.id(`group-statistics-now-${KUBA}`)).toHaveText('8');
    await expect(row(BARA)).toContainText('Nothing logged');
    expect(readCount() - readsBefore).toBeLessThanOrEqual(1);
    await screen.getByRole('button', {name: 'Next'}).click();
    await expect(periodName).toHaveText('December 2026');

    await periodTab('year').click();
    await expect(periodName).toHaveText('2026');
    await expect(comparison).toHaveText('vs 2025');
    await expect(change).toHaveText('19 more than at this point in 2025.');
    await expect(me).toContainText('was 7');
    await expect(me).toContainText('26');
    await expect(groups.id(`group-statistics-now-${KUBA}`)).toHaveText('19');

    // The same month a year earlier, in place of the month before.
    await periodTab('month').click();
    await screen.getByTestId('statistics-switch-comparison').click();
    await expect(comparison).toHaveText('vs December 2025');
    await expect(change).toHaveText(
      '1 more than at this point in December 2025.',
    );
    await expect(me).toContainText('was 4');
    await expect(row(KUBA)).toContainText('was 6');

    // The two side by side, over the list.
    await me.click();
    await expect(groups.pairSheet()).toHaveCount(0);
    await row(KUBA).click();
    const sheet = groups.pairSheet();
    const kuba = (figure: string): Locator =>
      groups.pairRow(sheet, figure, KUBA);
    await expect(sheet).toContainText('December 2026');
    await expect(kuba('freeDays')).toContainText('22 of 24');
    await expect(kuba('units')).toContainText('9');
    // 9 units on 2 days, and 6 on 1.
    await expect(kuba('unitsPerDay')).toHaveAccessibleName(
      'Kuba Dvořák: 4.5 units on a day with drinks by 24 December. By 24 December 2025 it was 6.',
    );
    await expect(kuba('sessions')).toHaveAccessibleName(
      'Kuba Dvořák: 2 sessions by 24 December. By 24 December 2025 it was 1.',
    );
    await expect(kuba('drinks')).toContainText('80% beer · 20% shots');
    await sheet.getByRole('button', {name: 'Close'}).click();
    await expect(sheet).toHaveCount(0);

    // Showing less takes everybody's amounts away, the user's own as well.
    await groups.id('group-statistics-change-sharing').click();
    await expect(groups.id('group-sharing-amounts')).toBeChecked();
    await groups.id('group-sharing-days').click();
    await expect(groups.id('group-sharing-days')).toBeChecked();
    await groups.backFrom('GroupSharingScreen').click();
    await expect(row(KUBA)).toContainText('22 of 24');
    await expect(groups.id('group-statistics-figures')).toHaveCount(0);
    await expect(groups.id('group-statistics-compare-more')).toBeVisible();
    await expect(groups.id('group-statistics-card')).not.toContainText(
      /unit|session|beer|wine/i,
    );

    await groups.id('group-month-stop').click();
    await expect(groups.groupScreen()).toBeVisible();
    await expect(groups.id('group-month-offer-folded')).toHaveText(
      'Compare statistics with friends',
    );
    await expect(groups.id('group-statistics-open')).toHaveCount(0);
    expect(
      api.callsTo('POST', /compare$/).map(call => call.body),
    ).toMatchObject([
      {share: true, statistics: 'amounts'},
      {share: true, statistics: 'days'},
      {share: false},
    ]);
  });

  test('put two people side by side without a list', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const {[ME]: myDays, [KUBA]: kubasDays} = HISTORY.people;
    const {members} = buildGroup();
    await openGroup(
      page,
      world({
        friends: [KUBA],
        groups: {
          [GROUP_ID]: buildGroup({
            members: {[KUBA]: members[KUBA], [ME]: members[ME]},
            shares_month: true,
            shares_statistics: 'amounts',
          }),
        },
        statistics: {
          [GROUP_ID]: {
            until: HISTORY.until,
            people: {[ME]: myDays, [KUBA]: kubasDays},
          },
        },
      }),
    );
    await groups.id('group-statistics-open').click();

    const pair = groups.id('group-statistics-pair');
    await expect(
      pair.getByRole('heading', {name: 'You and Kuba Dvořák'}),
    ).toBeVisible();
    await expect(groups.pairRow(pair, 'freeDays', KUBA)).toContainText(
      '22 of 24',
    );
    await expect(groups.pairRow(pair, 'units', KUBA)).toHaveAccessibleName(
      'Kuba Dvořák: 9 units by 24 December. By 24 November it was 8.',
    );
    await expect(groups.pairRow(pair, 'drinks', KUBA)).toContainText(
      '80% beer · 20% shots',
    );
    // Everything is on the screen, so there's nothing to choose or to open.
    await expect(groups.id('group-statistics-figures')).toHaveCount(0);
    await expect(groups.id(/^group-statistics-row-/)).toHaveCount(0);
    await expect(groups.pairSheet()).toHaveCount(0);
    await expect(groups.id('group-statistics-open-profile')).toBeVisible();
  });

  test('are nowhere with the flag off', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    const api = await openGroup(
      page,
      world({
        flags: {...FLAGS, GROUP_STATISTICS: false},
        groups: {
          [GROUP_ID]: buildGroup({
            shares_month: true,
            shares_statistics: 'amounts',
          }),
        },
      }),
    );

    // The group's page and the month's screen, as docs/groups.md has them.
    await expect(groups.id(`group-month-count-${KUBA}`)).toHaveText(
      '12 of 22 alcohol-free days',
    );
    await expect(groups.id(`group-month-usual-${KUBA}`)).toHaveText('Beer');
    await expect(groups.id('group-statistics-open')).toHaveCount(0);
    await groups.id('group-month-see-everyone').click();
    await expect(groups.id('GroupMonthScreen')).toContainText('Last month');
    await expect(groups.id('group-month-stop').first()).toBeVisible();

    await page.goto(`/groups/${GROUP_ID}/settings`);
    await expect(
      page.getByRole('switch', {name: 'Compare my month'}),
    ).toBeChecked();
    await expect(groups.id('group-settings-sharing')).toHaveCount(0);

    for (const path of ['statistics', 'sharing']) {
      await page.goto(`/groups/${GROUP_ID}/${path}`);
      await expect(groups.id('NotFoundScreen')).toBeVisible();
      await expect(groups.id(/^group-(statistics|sharing)/)).toHaveCount(0);
    }
    expect(api.callsTo('GET', /\/statistics/)).toEqual([]);
  });
});
