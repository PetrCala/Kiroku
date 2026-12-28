import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {reachAuthenticatedApp} from '../fixtures/devGates';
import {emptyWorld, FakeGroupsApi, FLAGS} from '../fixtures/groups';
import {
  buildOwnGroup,
  FRIENDS,
  GROUP_ID,
  KUBA,
  PEOPLE,
} from '../fixtures/groupWorlds';
import {
  goLive,
  logSession,
  onPageClock,
  startLive,
  tap,
  waitUntilOnTop,
} from '../fixtures/logging';
import {
  DAY,
  FakePlusServer,
  finishedSessions,
  forgetSightings,
  freeWorld,
  leaveApp,
  HOUR,
  paidRecord,
  PLUS_KEYS,
  pretendStore,
  readSightings,
  readStored,
  REVAMP_FLAGS,
  waitForAds,
} from '../fixtures/plus';
import type {Friend, PlusWorld} from '../fixtures/plus';
import texts from '../fixtures/texts';
import {GroupsPage} from '../pages/GroupsPage';
import {HomePage} from '../pages/HomePage';
import {PlusPage} from '../pages/PlusPage';
import {SessionPage} from '../pages/SessionPage';
import {TabNav} from '../pages/TabNav';

/**
 * Kiroku Plus (docs/premium.md): the plan's page, the palettes, our own ads and
 * the limits. The world of each test is made up in the page
 * (`fixtures/plus.ts`), so nothing is written anywhere and the shared account
 * stays as it is.
 *
 * Whatever sells Plus on the web, the ads included, needs the pretend store,
 * which production builds don't have. Those tests carry `@dev-build`.
 */

const PLUS_URL = '/settings/plus';
const PALETTES_URL = '/settings/preferences/color-palette';
const PREFERENCES = /^\/v1\/preferences$/;
const SPRITZ = {green: '#FFD9A0', yellow: '#FFB14A', orange: '#FF7A2F'};

/** Every place for an ad is as loud as it gets. */
const PUSHY = {nudges: {level: 'pushy'}};

/** Friends whose nights fill the feed: one session each, a day apart. */
function buildFriends(count: number): Friend[] {
  return Array.from({length: count}, (_, index) => ({
    id: `e2e-plus-friend-${index}`,
    name: `Friend ${index + 1}`,
    startedAt: [Date.now() - (index + 1) * DAY],
  }));
}

/** Both cards are due and as loud as they get, on Home and in its feed. */
function bothCardsDue(flags: Record<string, boolean>, isPlanOn = true) {
  return freeWorld({
    flags: {KIROKU_PLUS: isPlanOn, ...flags},
    plan: PUSHY,
    friends: buildFriends(8),
  });
}

/** The page over Home is due: a finished session of yesterday waits for it. */
function pageDue() {
  return freeWorld({
    flags: {KIROKU_PLUS: true, ...REVAMP_FLAGS},
    plan: PUSHY,
    nudges: {momentAt: Date.now() - 20 * HOUR},
  });
}

/** The card on Home was closed two days ago, so it isn't its turn. */
function cardClosed() {
  const closedAt = Date.now() - 2 * DAY;
  return {
    surfaces: {
      HOME_CARD: {
        lastShownAt: closedAt,
        lastAnsweredAt: closedAt,
        dismissals: 1,
      },
    },
  };
}

/** Boot into a world, on Home. */
async function openWorld(
  page: Page,
  overrides: Partial<PlusWorld> = {},
): Promise<FakePlusServer> {
  const server = new FakePlusServer(page, freeWorld(overrides));
  await server.open();
  return server;
}

/** Leave Home for another tab and come back. */
async function returnToHome(page: Page): Promise<void> {
  const tabs = new TabNav(page);
  await tabs.open('Settings');
  await expect(tabs.tabScreen('Settings')).toBeVisible();
  await tabs.open('Home');
}

/**
 * The card on Home, once it's due. It's there when Home comes to the front or
 * not on that visit. As the app opens, what it's decided by mostly isn't read
 * yet, so it comes with the first return.
 */
async function seeHomeCard(page: Page): Promise<void> {
  const plus = new PlusPage(page);
  await waitForAds(page);
  if ((await plus.homeCard().count()) === 0) {
    await returnToHome(page);
  }
  await expect(plus.homeCard()).toBeVisible();
}

/**
 * The page over Home, once it's due. It comes in the first moment after a return
 * or not at all, so a slow one may need another.
 */
async function seePageOverHome(page: Page): Promise<void> {
  const plus = new PlusPage(page);
  await expect(async () => {
    await returnToHome(page);
    await expect(plus.fullScreen()).toBeVisible({timeout: 2_000});
  }).toPass({timeout: 20_000});
}

/**
 * The ads that came up over or on top of Home by themselves. The card in the
 * feed isn't one: it lies further down and goes by rules of its own.
 */
async function readHomeAds(page: Page): Promise<string[]> {
  const {ads} = await readSightings(page);
  return ads.filter(testID => testID !== 'plus-feed-card');
}

/** Look through Home and its feed. */
async function scrollDown(page: Page): Promise<void> {
  await page.mouse.move(196, 420);
  for (let step = 0; step < 12; step += 1) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(100);
  }
}

test.afterEach(async ({authedPage: page}) => {
  await leaveApp(page);
});

test.describe('Kiroku Plus off', () => {
  test('nothing of it shows, whoever the server says has it', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const tabs = new TabNav(page);
    const server = await openWorld(page, {
      flags: {KIROKU_PLUS: false, ...REVAMP_FLAGS},
      plan: PUSHY,
      friends: buildFriends(8).map(friend => ({...friend, hasPlus: true})),
      nudges: {momentAt: Date.now() - 20 * HOUR},
    });

    await waitForAds(page);
    await returnToHome(page);
    await waitForAds(page);
    await expect(plus.coins()).toHaveCount(0);

    await tabs.open('Settings');
    await expect(
      page.getByRole('menuitem', {name: 'Preferences', exact: true}),
    ).toBeVisible();
    await expect(plus.settingsRow()).toHaveCount(0);

    await page.goto(PALETTES_URL);
    await expect(page.getByTestId('ColorPaletteScreen')).toBeVisible();
    await expect(page.getByText('Classic', {exact: true})).toBeVisible();
    await expect(plus.id('plus-palettes')).toHaveCount(0);

    await page.goto(PLUS_URL);
    await expect(tabs.tabScreen('Settings')).toBeVisible();
    await expect(page).not.toHaveURL(new RegExp(PLUS_URL));
    await expect(plus.screen()).toHaveCount(0);

    // Not even somebody who paid has a coin while the plan is off.
    server.world.record = paidRecord();
    await server.reopen();
    await waitForAds(page);
    await expect(plus.coins()).toHaveCount(0);
    expect((await readSightings(page)).ads).toEqual([]);
  });
});

test.describe('the page of the plan', () => {
  test('somebody without Plus sees what it adds and buys it @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    await openWorld(page);

    await new TabNav(page).open('Settings');
    await expect(plus.settingsRow()).toContainText(texts.plus.settings.text);
    await plus.settingsRow().click();
    await expect(plus.offer()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(PLUS_URL));

    for (const perk of [
      'AD_FREE',
      'EXTRA_PALETTES',
      'CUSTOM_PALETTE',
      'PLUS_COIN',
      'SESSION_PHOTOS',
    ]) {
      await expect(plus.id(`plus-perk-${perk}`)).toBeVisible();
    }
    // Crews are a part of it only while there are any.
    await expect(plus.id('plus-perk-OWN_CREWS')).toHaveCount(0);

    await expect(plus.id('plus-price')).toContainText('99 Kč');
    await expect(plus.id('plus-footer')).toContainText(
      texts.plus.page.perMonth,
    );
    await expect(
      plus
        .screen()
        .getByText(texts.plus.page.renewal({store: texts.plus.appStore})),
    ).toBeVisible();
    for (const link of [
      texts.plus.page.restore,
      texts.common.subscriptionTerms,
      texts.common.termsOfService,
      texts.common.privacyPolicy,
    ]) {
      await expect(plus.link(link)).toBeVisible();
    }

    // The close button leads back to where they came from.
    await plus.closeButton().click();
    await expect(plus.screen()).toBeHidden();
    await expect(plus.settingsRow()).toBeVisible();

    await plus.settingsRow().click();
    await plus.buyButton().click();
    await expect(plus.membership()).toBeVisible();
    await expect(plus.buyButton()).toHaveCount(0);
    await expect(plus.id('plus-standing')).toBeVisible();
    await expect(plus.screen()).toContainText(texts.plus.member.manage);
  });

  test('a purchase that was called off leaves the page as it was @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    await openWorld(page, {lab: pretendStore('cancelled')});
    await page.goto(PLUS_URL);

    await expect(plus.id('plus-price')).toContainText('99 Kč');
    const before = await plus.screen().innerText();
    await plus.buyButton().click();
    // Longer than the pretend store thinks about it.
    await page.waitForTimeout(2_500);
    await expect(plus.buyButton()).toBeEnabled();
    expect(await plus.screen().innerText()).toBe(before);
    await expect(plus.id('plus-notice')).toHaveCount(0);
  });

  test('a purchase that failed says so, and can be tried again @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    await openWorld(page, {lab: pretendStore('error')});
    await page.goto(PLUS_URL);

    await plus.buyButton().click();
    await expect(plus.id('plus-notice')).toHaveText(
      texts.plus.page.purchaseError,
    );
    await expect(plus.offer()).toBeVisible();
    await expect(plus.buyButton()).toBeEnabled();
  });

  test('a purchase that waits for approval says so @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    await openWorld(page, {lab: pretendStore('pending')});
    await page.goto(PLUS_URL);

    await plus.buyButton().click();
    await expect(
      plus.screen().getByText(texts.plus.page.pending),
    ).toBeVisible();
    await expect(plus.membership()).toHaveCount(0);
  });
});

test.describe('the palettes', () => {
  test('trying one on saves nothing, and keeping it goes over the plan @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const server = await openWorld(page);
    await page.goto(PALETTES_URL);

    await expect(plus.id('plus-palettes')).toBeVisible();
    const before = await plus.previewColors();
    expect(before).not.toContain('rgb(255, 122, 47)');
    await plus.palette('spritz').click();
    await expect(plus.palette('spritz')).toBeChecked();
    await expect
      .poll(() => plus.previewColors())
      .toContain('rgb(255, 122, 47)');
    await expect(plus.id('keep-palette')).toContainText(
      texts.plus.palettes.suitsYou({name: 'Spritz'}),
    );

    // It's theirs only for as long as they look.
    await page.waitForTimeout(1_500);
    expect(server.writesTo(PREFERENCES)).toEqual([]);
    await page.goto(PALETTES_URL);
    await expect(plus.palette('spritz')).not.toBeChecked();

    await plus.palette('spritz').click();
    await plus.id('keep-palette-button').click();
    await expect(plus.offer()).toBeVisible();
    expect(server.writesTo(PREFERENCES)).toEqual([]);

    await plus.buyButton().click();
    await expect
      .poll(() => server.writesTo(PREFERENCES).map(({body}) => body))
      .toEqual([
        expect.objectContaining({
          session_color_palette: expect.objectContaining(SPRITZ) as unknown,
        }),
      ]);
  });
});

test.describe('the ads', () => {
  test("stay away where Plus can't be bought", async ({authedPage: page}) => {
    // The web without the pretend store. With it, the cards come in this world,
    // and the page on the return: see "logging with every ad due".
    await openWorld(page, {
      ...bothCardsDue(REVAMP_FLAGS),
      nudges: {momentAt: Date.now() - 60 * HOUR},
      lab: undefined,
    });
    await waitForAds(page);
    await returnToHome(page);
    await waitForAds(page);
    await scrollDown(page);
    expect((await readSightings(page)).ads).toEqual([]);

    // What there is to buy is still there to read about.
    await new TabNav(page).open('Settings');
    await expect(new PlusPage(page).settingsRow()).toBeVisible();
  });
});

test.describe('the card on Home', () => {
  test('comes to somebody without Plus, and once closed stays away @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const server = await openWorld(page);

    await seeHomeCard(page);
    await expect(
      plus.homeCard().getByText(texts.plus.ads.label, {exact: true}),
    ).toBeVisible();
    // Every "no ad came up" below goes by this record, so it has to see one.
    expect(await readHomeAds(page)).toEqual(['plus-home-card']);

    // It's still there the next time, until somebody closes it.
    await server.reopen();
    await seeHomeCard(page);

    await plus.id('plus-home-card-close').click();
    await expect(plus.homeCard()).toHaveCount(0);
    await expect
      .poll(() => readStored(page, PLUS_KEYS.NUDGES))
      .toHaveProperty('surfaces.HOME_CARD.dismissals', 1);
    await forgetSightings(page);
    await server.reopen();
    await waitForAds(page);
    await returnToHome(page);
    await waitForAds(page);
    expect(await readHomeAds(page)).toEqual([]);
  });

  test('is there as the app opens again, without a return to Home @dev-build', async ({
    authedPage: page,
  }) => {
    // That they don't have Plus is known from the time before.
    const server = await openWorld(page);
    await waitForAds(page);
    await server.reopen(10 * HOUR);
    await waitForAds(page);
    await expect(new PlusPage(page).homeCard()).toBeVisible();
  });

  test('leads to the plan @dev-build', async ({authedPage: page}) => {
    const plus = new PlusPage(page);
    // The one that was seen the longest time ago is next: the coin.
    const seen = Date.now() - 10 * DAY;
    await openWorld(page, {
      nudges: {
        adsSeen: {
          ad_free: seen,
          palette: seen,
          spritz: seen,
          crews: seen,
          photos: seen,
        },
      },
    });

    await seeHomeCard(page);
    await expect(plus.homeCard()).toContainText(texts.plus.ads.coin.title);
    await plus.id('plus-home-card-open').click();
    await expect(plus.offer()).toBeVisible();
    await plus.closeButton().click();
    await expect(page.getByTestId('Home Screen')).toBeVisible();
    await expect(plus.homeCard()).toHaveCount(0);
  });

  test('keeps quiet for eight hours after a drink @dev-build', async ({
    authedPage: page,
  }) => {
    const server = await openWorld(page, {
      plan: PUSHY,
      sessions: finishedSessions(5, 5 * HOUR),
    });

    await waitForAds(page);
    await returnToHome(page);
    await waitForAds(page);
    expect((await readSightings(page)).ads).toEqual([]);

    // The same person, once the eight hours are over.
    await server.reopen(4 * HOUR);
    await seeHomeCard(page);
  });

  test('keeps quiet in the first week @dev-build', async ({
    authedPage: page,
  }) => {
    const server = await openWorld(page, {
      plan: PUSHY,
      accountMadeAt: Date.now() - 5 * DAY,
    });

    await waitForAds(page);
    await returnToHome(page);
    await waitForAds(page);
    expect((await readSightings(page)).ads).toEqual([]);

    await server.reopen(3 * DAY);
    await seeHomeCard(page);
  });

  test('goes while a session is live @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const session = new SessionPage(page);
    const server = await openWorld(page, {plan: PUSHY});
    await seeHomeCard(page);

    await session.startLiveSession();
    await forgetSightings(page);
    await server.reopen();
    await expect(new HomePage(page).liveSessionCard()).toBeVisible();
    await waitForAds(page);
    expect((await readSightings(page)).ads).toEqual([]);
  });
});

test.describe('the card in the feed', () => {
  /**
   * Scroll down Home until the ad is there, or to its end. An ad is only ever
   * put below the screen, so it has to be decided before the scroll begins.
   */
  async function scrollToAd(page: Page): Promise<boolean> {
    const plus = new PlusPage(page);
    await page.mouse.move(196, 420);
    for (let step = 0; step < 25; step += 1) {
      if ((await plus.feedCard().count()) > 0) {
        await plus.feedCard().scrollIntoViewIfNeeded();
        return true;
      }
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(150);
    }
    return false;
  }

  function feedWorld(friendCount: number): Partial<PlusWorld> {
    return {
      flags: {KIROKU_PLUS: true, ...REVAMP_FLAGS},
      sessions: finishedSessions(3, 26 * HOUR),
      friends: buildFriends(friendCount),
    };
  }

  test('lies between two sessions, says whose it is, and closes @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const cards = new HomePage(page).feedCards();
    await openWorld(page, feedWorld(7));
    await expect(cards.first()).toBeVisible();
    await waitForAds(page);

    expect(await scrollToAd(page)).toBe(true);
    await expect(plus.feedCard()).toContainText(texts.plus.ads.label);
    const ad = await plus.feedCard().boundingBox();
    const tops = await cards.evaluateAll(elements =>
      elements.map(element => element.getBoundingClientRect().top),
    );
    expect(tops.filter(top => top < (ad?.y ?? 0))).not.toHaveLength(0);
    expect(tops.filter(top => top > (ad?.y ?? 0))).not.toHaveLength(0);

    await plus.id('plus-feed-card-close').click();
    await expect(plus.feedCard()).toHaveCount(0);
    await forgetSightings(page);
    expect(await scrollToAd(page)).toBe(false);
    expect((await readSightings(page)).ads).toEqual([]);
  });

  test("doesn't come where it would be the last @dev-build", async ({
    authedPage: page,
  }) => {
    const server = await openWorld(page, feedWorld(1));
    const cards = new HomePage(page).feedCards();
    await expect(cards.first()).toBeVisible();
    await waitForAds(page);
    expect(await scrollToAd(page)).toBe(false);

    // With one more session below it there's room.
    server.world = freeWorld(feedWorld(2));
    await server.open();
    await expect(cards.first()).toBeVisible();
    await waitForAds(page);
    expect(await scrollToAd(page)).toBe(true);
  });
});

test.describe('the page over Home', () => {
  /** Its buttons take no tap in the first moment, so try until one counts. */
  async function closeFullScreen(page: Page, testID: string): Promise<void> {
    const plus = new PlusPage(page);
    await expect(async () => {
      if ((await plus.fullScreen().count()) > 0) {
        await plus.id(testID).click({timeout: 1_000});
      }
      await expect(plus.fullScreen()).toHaveCount(0, {timeout: 1_000});
    }).toPass({timeout: 10_000});
  }

  test('comes on a return to Home the day after a session @dev-build', async ({
    authedPage: page,
  }) => {
    const session = new SessionPage(page);
    const server = await openWorld(page, {nudges: cardClosed()});

    // Without a finished session there's no page, however often they come back.
    await returnToHome(page);
    await waitForAds(page);

    await session.startLiveSession();
    await session.logOneDrink();
    await session.save();
    await session.detailConfirmButton().click();
    // Not now: the last drink was a minute ago. The card in the feed was there
    // before the session, and is gone as well.
    await waitForAds(page);
    expect(await readHomeAds(page)).toEqual([]);
    await forgetSightings(page);
    await returnToHome(page);
    await waitForAds(page);
    await scrollDown(page);
    await expect(new PlusPage(page).feedCard()).toHaveCount(0);
    expect((await readSightings(page)).ads).toEqual([]);
    expect(await readStored(page, PLUS_KEYS.NUDGES)).toHaveProperty('momentAt');

    // The next day it waits for a return to Home, and never meets somebody who
    // has only just opened the app.
    await server.reopen(20 * HOUR);
    await waitForAds(page);
    expect(await readHomeAds(page)).toEqual([]);
    await seePageOverHome(page);

    await closeFullScreen(page, 'plus-full-screen-close');
    await expect(page.getByTestId('Home Screen')).toBeVisible();

    // Once is enough.
    await forgetSightings(page);
    await returnToHome(page);
    await waitForAds(page);
    expect(await readHomeAds(page)).toEqual([]);
  });

  test('closes with "Not now" @dev-build', async ({authedPage: page}) => {
    await openWorld(page, pageDue());
    await seePageOverHome(page);

    await closeFullScreen(page, 'plus-full-screen-not-now');
    await expect(new SessionPage(page).fab()).toBeVisible();
  });

  test('closes with Escape @dev-build', async ({authedPage: page}) => {
    const plus = new PlusPage(page);
    await openWorld(page, pageDue());
    await seePageOverHome(page);
    // The page takes the focus once it has slid in, and hears keys from then on.
    await expect(plus.id('plus-full-screen-close')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(plus.fullScreen()).toHaveCount(0);
    await expect(new SessionPage(page).fab()).toBeVisible();
  });

  test("doesn't come after a look at an older session @dev-build", async ({
    authedPage: page,
  }) => {
    await openWorld(page, {
      sessions: finishedSessions(5, 14 * DAY),
      nudges: cardClosed(),
    });

    await new HomePage(page).openLastSession();
    await new SessionPage(page).detailConfirmButton().click();
    await waitForAds(page);
    await returnToHome(page);
    await waitForAds(page);
    expect(await readHomeAds(page)).toEqual([]);
  });

  test('goes before a new card on Home for two days @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const server = await openWorld(page, pageDue());
    await seePageOverHome(page);
    expect((await readSightings(page)).ads).not.toContain('plus-home-card');

    // After that the card doesn't wait any longer, and has the return to itself.
    server.world = {
      ...pageDue(),
      nudges: {momentAt: Date.now() - 50 * HOUR},
    };
    await server.open();
    await seeHomeCard(page);
    await waitForAds(page);
    await expect(plus.fullScreen()).toHaveCount(0);
  });
});

test.describe('the limit on crews', () => {
  const NEW_CREW = /^\/v1\/groups$/;

  async function openFriends(page: Page, api: FakeGroupsApi): Promise<void> {
    await api.install(page);
    await page.goto('/');
    await reachAuthenticatedApp(page);
    await new TabNav(page).open('Friends');
    // The list is built anew once the friends are there, and a sheet that was
    // open until then goes with the old one.
    await expect(page.getByText(PEOPLE[KUBA].name).first()).toBeVisible();
  }

  function crewsWorld(groups: ReturnType<typeof emptyWorld>['groups']) {
    return emptyWorld({
      flags: {...FLAGS, KIROKU_PLUS: true},
      friends: FRIENDS,
      people: PEOPLE,
      groups,
    });
  }

  test('a second crew opens the sheet and creates nothing', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const groups = new GroupsPage(page);
    const api = new FakeGroupsApi(crewsWorld({[GROUP_ID]: buildOwnGroup()}));
    await openFriends(page, api);

    await groups.id('group-strip-new').click();
    await expect(plus.crewLimitSheet()).toBeVisible();
    await expect(plus.crewLimitSheet()).toContainText(
      texts.plus.limits.crews.title({count: 1}),
    );
    await plus.id('plus-limit-not-now').click();
    await expect(plus.crewLimitSheet()).toHaveCount(0);
    await expect(groups.strip()).toBeVisible();
    await expect(groups.id('group-name')).toHaveCount(0);

    await groups.id('group-strip-new').click();
    await plus.id('plus-limit-see-plus').click();
    await expect(plus.offer()).toBeVisible();
    await expect(plus.id('plus-perk-OWN_CREWS')).toBeVisible();
    expect(api.callsTo('POST', NEW_CREW)).toEqual([]);
  });

  test("the server's refusal opens the same sheet", async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const groups = new GroupsPage(page);
    // This device doesn't know of the crew they started on another one.
    const api = new FakeGroupsApi(crewsWorld({}));
    api.override = call =>
      call.method === 'POST' && NEW_CREW.test(call.path)
        ? {
            status: 409,
            body: {
              jsonCode: 409,
              reason: 'plus_limit',
              feature: 'OWN_CREWS',
              limit: 1,
            },
          }
        : undefined;
    await openFriends(page, api);

    await groups.firstGroupLine().click();
    await groups.id('group-name').fill('Parta z práce');
    await groups.id('group-form-submit').click();
    await expect(plus.crewLimitSheet()).toBeVisible();
    await expect(plus.crewLimitSheet()).toContainText(
      texts.plus.limits.crews.title({count: 1}),
    );
    expect(api.callsTo('POST', NEW_CREW)).toHaveLength(1);

    // What they typed is still there.
    await plus.id('plus-limit-not-now').click();
    await expect(plus.crewLimitSheet()).toHaveCount(0);
    await expect(groups.id('group-name')).toHaveValue('Parta z práce');
  });
});

test.describe('somebody with Plus', () => {
  test('has no ads anywhere, a coin and their own page @dev-build', async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const server = await openWorld(page, {
      flags: {KIROKU_PLUS: true, ...REVAMP_FLAGS},
      plan: PUSHY,
      record: paidRecord(),
      friends: buildFriends(8),
      nudges: {momentAt: Date.now() - 20 * HOUR},
    });

    await expect(plus.coins().first()).toBeVisible();
    await waitForAds(page);
    await returnToHome(page);
    await waitForAds(page);
    await scrollDown(page);
    expect((await readSightings(page)).ads).toEqual([]);

    await new TabNav(page).open('Settings');
    await expect(plus.settingsRow()).toContainText(
      texts.plus.settings.renews({date: ''}).trim(),
    );
    await plus.settingsRow().click();
    await expect(plus.membership()).toBeVisible();
    await expect(plus.id('plus-standing')).toContainText(
      texts.plus.settings.renews({date: ''}).trim(),
    );
    await expect(plus.buyButton()).toHaveCount(0);

    // It's Plus that kept them away: without it the same world has them.
    server.world = freeWorld({
      ...server.world,
      record: undefined,
      nudges: undefined,
    });
    await server.open();
    await seeHomeCard(page);
  });
});

/**
 * Logging a drink is what the app is for, and nothing of Plus may stand in its
 * way (docs/premium.md, 2 and 4.2). These run the way to a drink with every ad
 * due and as loud as they get, tap where a finger would, and compare it with
 * the same way without the plan. An ad, a sheet, a question or a wait anywhere
 * on it fails them. How much work the app does on the way isn't judged here: a
 * machine that runs tests can't tell.
 */
test.describe('logging with every ad due', () => {
  /**
   * How much later a button may be there before it counts as a wait: 3 looks
   * of the page's clock. Two runs of the same way are up to one apart.
   */
  const TOLERANCE_MS = 150;

  const SCREENS = [
    {name: 'the old session screen', flags: {}},
    {name: 'the capture screen', flags: REVAMP_FLAGS},
  ];

  for (const {name, flags} of SCREENS) {
    test(`takes the same steps as without the plan, on ${name} @dev-build`, async ({
      authedPage: page,
    }) => {
      test.setTimeout(300_000);
      const session = new SessionPage(page);
      const card = new PlusPage(page).homeCard();
      const server = new FakePlusServer(page, bothCardsDue(flags, false));
      await page.clock.install();

      // Both runs come to Home the same way, so that only the ads differ.
      await server.open();
      await waitForAds(page);
      await returnToHome(page);
      await waitForAds(page);
      await expect(card).toHaveCount(0);
      const placeWithout = await session.fab().boundingBox();
      const without = await onPageClock(page, reach => logSession(page, reach));

      server.world = bothCardsDue(flags);
      await server.open();
      await waitForAds(page);
      await returnToHome(page);
      await waitForAds(page);
      await expect(card).toBeVisible();
      expect(await session.fab().boundingBox()).toEqual(placeWithout);
      const withAds = await onPageClock(page, reach => logSession(page, reach));

      expect(withAds.sightings.ads).toEqual([]);
      expect(withAds.sightings.layers).toEqual(without.sightings.layers);
      expect(withAds.sightings.paths).toEqual(without.sightings.paths);
      expect(Object.keys(withAds.waits)).toEqual(Object.keys(without.waits));
      expect(
        Object.keys(withAds.waits).filter(
          step =>
            withAds.waits[step] > (without.waits[step] ?? 0) + TOLERANCE_MS,
        ),
        `the waits without the plan were ${JSON.stringify(without.waits)}, and with it ${JSON.stringify(withAds.waits)}`,
      ).toEqual([]);
      expect(server.writes.length).toBeGreaterThan(0);

      // And nothing for the evening on, so the next one starts the same.
      await waitForAds(page);
      await returnToHome(page);
      const next = await logSession(page);
      expect(next.sightings.ads).toEqual([]);
      expect(next.sightings.layers).toEqual(without.sightings.layers);
    });
  }

  test("doesn't wait for a server that never answers @dev-build", async ({
    authedPage: page,
  }) => {
    const server = new FakePlusServer(page, bothCardsDue(REVAMP_FLAGS));
    await server.open();
    await seeHomeCard(page);

    await server.goSilent();
    const answered = server.writes.length;
    const run = await logSession(page);
    expect(run.sightings.ads).toEqual([]);
    expect(server.writes).toHaveLength(answered);
  });

  /**
   * Come back to Home with the finger already on its way to the start button. It
   * lands there before the page over Home shows, or as that begins to slide in.
   */
  async function returnAndTapStart(
    page: Page,
    server: FakePlusServer,
    moment: 'before the page' | 'as the page comes',
  ): Promise<void> {
    const tabs = new TabNav(page);
    await expect(async () => {
      server.world = pageDue();
      await server.open();
      const start = new SessionPage(page).fab();
      const {x, y} = await waitUntilOnTop(start, 'The start button');
      const button = await start.elementHandle();
      await tabs.open('Settings');
      await expect(tabs.tabScreen('Settings')).toBeVisible();
      await forgetSightings(page);
      await tabs.open('Home');
      await page.waitForFunction(
        ([element, left, top, isPageAwaited]) => {
          const isPageThere = () =>
            !!document.querySelector('[data-testid="plus-full-screen"]');
          if (
            !element?.contains(document.elementFromPoint(left, top)) ||
            isPageThere() !== isPageAwaited
          ) {
            return false;
          }
          window.addEventListener(
            'pointerdown',
            ({target}) => {
              const isOnStart =
                target instanceof Node && element.contains(target);
              document.body.dataset.tapped = isOnStart
                ? `start, ${isPageThere() ? 'as the page comes' : 'before the page'}`
                : 'something else';
            },
            {capture: true, once: true},
          );
          return true;
        },
        [button, x, y, moment === 'as the page comes'] as const,
        {polling: 'raf', timeout: 2_000},
      );
      await page.mouse.click(x, y);
      // On a slow machine it's another moment by the time of the tap, and the
      // way starts over.
      expect(await page.evaluate(() => document.body.dataset.tapped)).toBe(
        `start, ${moment}`,
      );
    }).toPass({timeout: 90_000});
  }

  test('the page over Home never comes between the start button and a session @dev-build', async ({
    authedPage: page,
  }) => {
    test.slow();
    const session = new SessionPage(page);
    const server = new FakePlusServer(page, pageDue());

    // The page is due within a second after the return. The menu is open by then,
    // and "Live" is tapped before, during and long after that time.
    for (const pauseInMenu of [0, 300, 900, 2_000, 3_500]) {
      await returnAndTapStart(page, server, 'before the page');
      await goLive(page, pauseInMenu);
      await expect(session.liveScreen()).toBeVisible();
      await tap(page, session.firstAddDrinkButton(), 'The first drink');
      await expect(session.totalUnits()).not.toHaveText('0');
      expect(
        (await readSightings(page)).ads,
        `with ${pauseInMenu} ms in the menu`,
      ).toEqual([]);
    }

    // It really was due: whoever only looks at Home gets it.
    server.world = pageDue();
    await server.open();
    await seePageOverHome(page);
  });

  test('the page over Home goes away for a tap on the start button @dev-build', async ({
    authedPage: page,
  }) => {
    test.slow();
    const session = new SessionPage(page);
    const server = new FakePlusServer(page, pageDue());

    await returnAndTapStart(page, server, 'as the page comes');
    await expect(new PlusPage(page).fullScreen()).toHaveCount(0, {
      timeout: 1_000,
    });
    await goLive(page);
    await expect(session.liveScreen()).toBeVisible();
  });

  test("the page over Home doesn't take a tap meant for the start button @dev-build", async ({
    authedPage: page,
  }) => {
    const plus = new PlusPage(page);
    const session = new SessionPage(page);
    await openWorld(page, pageDue());
    const button = await waitUntilOnTop(session.fab(), 'The start button');

    // The finger is on its way as the page slides over the button.
    await expect(async () => {
      await returnToHome(page);
      await page.waitForFunction(
        ({x, y}) =>
          !!document
            .elementFromPoint(x, y)
            ?.closest('[data-testid="plus-full-screen-page"]'),
        button,
        {polling: 'raf', timeout: 2_000},
      );
    }).toPass({timeout: 20_000});
    await page.mouse.click(button.x, button.y);
    await page.waitForTimeout(1_500);
    await expect(page).toHaveURL(/\/home$/);
    await expect(plus.screen()).toHaveCount(0);
  });

  test('a drink from Home and a session of another day have a free way too @dev-build', async ({
    authedPage: page,
  }) => {
    const home = new HomePage(page);
    const session = new SessionPage(page);
    const server = new FakePlusServer(page, bothCardsDue(REVAMP_FLAGS));
    await server.open();
    await seeHomeCard(page);

    // A past session, from the same menu.
    await forgetSightings(page);
    await tap(page, session.fab(), 'The start button');
    await tap(
      page,
      page.getByRole('menuitem', {name: 'Edit', exact: true}),
      '"Edit"',
    );
    await expect(page).toHaveURL(/session-date-screen/);
    expect((await readSightings(page)).ads).toEqual([]);

    // A drink from the card of the live session.
    server.world = bothCardsDue(REVAMP_FLAGS);
    await server.open();
    await seeHomeCard(page);
    await forgetSightings(page);
    await startLive(page);
    await server.reopen();
    await expect(home.liveSessionCard()).toBeVisible();
    const units = page.getByTestId('live-session-card-units');
    const before = await units.innerText();
    await tap(
      page,
      page.getByTestId(/^live-session-card-add-/).first(),
      'A drink on the card',
    );
    await expect(units).not.toHaveText(before);
    await waitForAds(page);
    expect((await readSightings(page)).ads).toEqual([]);
  });
});
