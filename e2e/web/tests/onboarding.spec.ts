import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {
  hasE2EHooks,
  isOnboardingSkipped,
  setForceOffline,
} from '../fixtures/e2eHooks';
import {readPersistedOnyxValue} from '../fixtures/featureFlags';
import {reachOnboarding, serveFirstRun} from '../fixtures/firstRun';
import {FirstRunPage} from '../pages/FirstRunPage';
import {HomePage} from '../pages/HomePage';
import {SessionPage} from '../pages/SessionPage';
import {TabNav} from '../pages/TabNav';

/**
 * The first run (docs/onboarding.md, behind `FIRST_RUN_SETUP`): onboarding with
 * the usual drinks step, Home's first drinks, and the same drinks in Settings.
 *
 * The signed-in test account plays a new one: `fixtures/firstRun.ts` rewrites
 * what the app boots with and answers every write itself, so nothing here
 * reaches the shared dev account.
 */

/** The whole feature, in sessions that have servings and are written by ops. */
const FLAGS = {
  FIRST_RUN_SETUP: true,
  SESSIONS_V2_SCHEMA: true,
  SESSION_OPS: true,
};
const PREFERENCES_PATH = '/v1/preferences';
const USERNAME_PATH = '/v1/profile/username';
const COMPLETE_PATH = '/v1/onboarding/complete';
const SESSION_OPS_PATH = '/v1/sessions/ops';
const CAPTURE_LOCATION_PATH = '/v1/session-locations/capture';

const PICKED = {
  order: ['wine', 'beer'],
  order_at: 1_700_000_000_000,
  servings: [{key: 'wine', volume_ml: 200, abv: 0.12}],
};

/**
 * Open the app on onboarding's first step, or skip the test on a build that
 * has none. The app has to come up first and the build says itself why there
 * is no onboarding, so a broken one fails here instead of skipping.
 */
async function openOnboarding(page: Page): Promise<void> {
  await page.goto('/');
  await expect(
    page
      .getByTestId('TermsScreen')
      .or(page.getByTestId('Home Screen'))
      .or(page.getByRole('button', {name: /^(Skip verification|Přeskočit)/}))
      .first(),
  ).toBeVisible({timeout: 45_000});
  test.skip(
    !(await hasE2EHooks(page)),
    'Needs a dev build (npm run web or a preview channel): the page hooks are __DEV__ only.',
  );
  test.skip(
    await isOnboardingSkipped(page),
    'This build was made with SKIP_ONBOARDING=true, as the preview channels are.',
  );
  await reachOnboarding(page);
}

test.describe('Onboarding', {tag: '@dev-build'}, () => {
  test('a new account picks its drinks and logs the first one from Home', async ({
    authedPage,
  }) => {
    const firstRun = new FirstRunPage(authedPage);
    const session = new SessionPage(authedPage);
    const {writesTo} = await serveFirstRun(authedPage, {flags: FLAGS});
    await openOnboarding(authedPage);

    await expect(firstRun.termsScreen()).toContainText('Step 1 of 3');
    await firstRun.acceptTerms();
    await expect(firstRun.usernameScreen()).toContainText('Step 2 of 3');
    await firstRun.continueFromUsername();
    await expect(firstRun.usualDrinksScreen()).toContainText('Step 3 of 3');

    // Back to the username and on again, with the name as it is.
    await firstRun.goBackFromUsualDrinks();
    await expect(firstRun.usernameScreen()).toBeVisible();
    await firstRun.continueFromUsername();
    await expect(firstRun.usualDrinksScreen()).toBeVisible();
    expect(writesTo(USERNAME_PATH)).toHaveLength(1);

    expect(await firstRun.drinkRowKeys()).toEqual([
      'beer',
      'small_beer',
      'wine',
      'strong_shot',
      'weak_shot',
      'cocktail',
      'other',
    ]);

    // Picked against the order of the rows, so that Home can only have the
    // order from the taps.
    await expect(firstRun.finishButton()).toHaveText('Skip');
    await firstRun.toggleDrink('wine');
    await firstRun.toggleDrink('beer');
    await expect(firstRun.drinkRow('wine')).toBeChecked();
    await expect(firstRun.drinkRow('beer')).toBeChecked();
    await expect(firstRun.drinkRow('cocktail')).not.toBeChecked();
    await expect(firstRun.finishButton()).toHaveText('Continue');

    await expect(firstRun.drinkServing('beer')).toHaveText('500 ml · 5%');
    await firstRun.drinkServing('beer').click();
    await firstRun.servingStep('beer', 'size', 'less').click();
    await expect(firstRun.drinkServing('beer')).toHaveText('400 ml · 5%');

    // The row above stays open, so the tapped one stays under the thumb.
    const servingTop = async () =>
      (await firstRun.drinkServing('wine').boundingBox())?.y;
    const topBefore = await servingTop();
    await firstRun.drinkServing('wine').click();
    await expect(firstRun.servingStep('wine', 'size', 'less')).toBeVisible();
    await expect(firstRun.servingStep('beer', 'size', 'less')).toBeVisible();
    expect(await servingTop()).toBe(topBefore);

    await firstRun.finishButton().click();
    await expect(firstRun.firstDrinks()).toBeVisible();
    await expect(firstRun.usualDrinksScreen()).toBeHidden();
    expect(await firstRun.firstDrinkKeys()).toEqual(['wine', 'beer']);
    await expect(firstRun.firstDrink('beer')).toContainText('400 ml · 5%');

    await expect.poll(() => writesTo(COMPLETE_PATH)).toHaveLength(1);
    expect(writesTo(PREFERENCES_PATH)).toEqual([
      expect.objectContaining({
        usual_drinks: {
          order: ['wine', 'beer'],
          order_at: expect.any(Number) as unknown,
          servings: [{key: 'beer', volume_ml: 400, abv: 0.05}],
        },
      }),
    ]);

    await firstRun.firstDrink('beer').click();
    await expect(session.liveScreen()).toBeVisible();
    await expect(session.lastDrinkRow()).toHaveCount(1);
    await expect(session.lastDrinkRow()).toContainText('Beer');
    await expect(session.lastDrinkRow()).toContainText('400 ml');
    await expect
      .poll(() =>
        writesTo(SESSION_OPS_PATH).filter(({type}) => type === 'add_entry'),
      )
      .toEqual([
        expect.objectContaining({
          payload: expect.objectContaining({
            key: 'beer',
            count: 1,
            volume_ml: 400,
            abv: 0.05,
          }) as unknown,
        }),
      ]);
  });

  test('skipping is an answer too, and Home offers three common drinks', async ({
    authedPage,
  }) => {
    const firstRun = new FirstRunPage(authedPage);
    const {writesTo} = await serveFirstRun(authedPage, {flags: FLAGS});
    await openOnboarding(authedPage);
    await firstRun.acceptTerms();
    await firstRun.continueFromUsername();

    // A second tap on the way out must not save or leave a second time.
    await firstRun.finishButton().dblclick();

    await expect(firstRun.firstDrinks()).toBeVisible();
    expect(await firstRun.firstDrinkKeys()).toEqual([
      'beer',
      'strong_shot',
      'wine',
    ]);
    await expect.poll(() => writesTo(COMPLETE_PATH)).toHaveLength(1);
    expect(writesTo(PREFERENCES_PATH)).toEqual([
      expect.objectContaining({
        usual_drinks: expect.objectContaining({
          order: [],
          order_at: expect.any(Number) as unknown,
        }) as unknown,
      }),
    ]);
  });

  test('reloaded on the last step it still goes back a step at a time', async ({
    authedPage,
  }) => {
    const firstRun = new FirstRunPage(authedPage);
    const {writesTo} = await serveFirstRun(authedPage, {flags: FLAGS});
    await openOnboarding(authedPage);
    await firstRun.acceptTerms();
    await firstRun.continueFromUsername();
    await expect(firstRun.usualDrinksScreen()).toBeVisible();

    await authedPage.reload();
    await reachOnboarding(authedPage, firstRun.usualDrinksScreen());

    await firstRun.goBackFromUsualDrinks();
    await expect(firstRun.usernameScreen()).toBeVisible();
    await firstRun.goBackFromUsername();
    await expect(firstRun.termsScreen()).toBeVisible();

    // Still in onboarding, which goes on from here as it did the first time.
    await firstRun.acceptTerms();
    await firstRun.continueFromUsername();
    await expect(firstRun.usualDrinksScreen()).toBeVisible();
    expect(writesTo(COMPLETE_PATH)).toEqual([]);
  });

  test('without the flag it is two steps and Home’s welcome', async ({
    authedPage,
  }) => {
    const firstRun = new FirstRunPage(authedPage);
    const {writesTo} = await serveFirstRun(authedPage, {
      flags: {...FLAGS, FIRST_RUN_SETUP: false},
    });
    await openOnboarding(authedPage);

    await expect(firstRun.termsScreen()).toContainText('Step 1 of 2');
    await expect(firstRun.languageSwitch()).toBeHidden();
    await firstRun.acceptTerms();
    await expect(firstRun.usernameScreen()).toContainText('Step 2 of 2');
    await firstRun.continueFromUsername();

    await expect(authedPage.getByText('Welcome to Kiroku!')).toBeVisible();
    await expect(firstRun.firstDrinks()).toBeHidden();
    await expect.poll(() => writesTo(COMPLETE_PATH)).toHaveLength(1);
    expect(writesTo(PREFERENCES_PATH)).toEqual([]);
  });
});

test.describe('Onboarding in a Czech browser', {tag: '@dev-build'}, () => {
  test('starts in Czech and switches to English for good', async ({
    browser,
    workerStorageState,
  }) => {
    const context = await browser.newContext({
      storageState: workerStorageState,
      locale: 'cs-CZ',
    });
    const page = await context.newPage();
    const firstRun = new FirstRunPage(page);
    const {writesTo} = await serveFirstRun(page, {flags: FLAGS});
    await openOnboarding(page);

    await expect(firstRun.termsScreen()).toContainText('Krok 1 z 3');
    await expect(firstRun.languageSwitch()).toHaveText('English');
    await firstRun.languageSwitch().click();
    await expect(firstRun.termsScreen()).toContainText('Step 1 of 3');
    await expect(firstRun.languageSwitch()).toHaveText('Čeština');

    await firstRun.acceptTerms();
    await expect(firstRun.usernameScreen()).toContainText('Step 2 of 3');
    await expect
      .poll(() => writesTo(PREFERENCES_PATH).map(({locale}) => locale))
      .toEqual(['cs_cz', 'en']);
    await context.close();
  });
});

test.describe('Home before the first session', () => {
  test('one drink lands for a double tap, and the list makes way for the session', async ({
    authedPage,
  }) => {
    const firstRun = new FirstRunPage(authedPage);
    const home = new HomePage(authedPage);
    const session = new SessionPage(authedPage);
    await serveFirstRun(authedPage, {
      flags: FLAGS,
      isOnboarded: true,
      preferences: {usual_drinks: PICKED},
    });
    await home.goto();
    await expect(firstRun.firstDrinks()).toBeVisible();

    await firstRun.firstDrink('wine').dblclick();

    await expect(session.liveScreen()).toBeVisible();
    await expect(session.lastDrinkRow()).toHaveCount(1);
    await expect(session.lastDrinkRow()).toContainText('200 ml');

    await authedPage.goBack();
    await expect(home.liveSessionCard()).toBeVisible();
    await expect(firstRun.firstDrinks()).toBeHidden();
  });

  test('the first drink gets a location when that is allowed over it', async ({
    authedPage,
  }) => {
    const firstRun = new FirstRunPage(authedPage);
    const session = new SessionPage(authedPage);
    const {writesTo} = await serveFirstRun(authedPage, {
      flags: FLAGS,
      isOnboarded: true,
      preferences: {
        usual_drinks: PICKED,
        location_prompt_seen: false,
        track_location_during_sessions: false,
      },
    });
    await authedPage
      .context()
      .setGeolocation({latitude: 10, longitude: 20, accuracy: 5});
    await new HomePage(authedPage).goto();

    await firstRun.firstDrink('wine').click();
    // The session asks only now, with the drink already in it.
    await expect(session.locationSheetButton()).toBeVisible();
    await expect(session.lastDrinkRow()).toHaveCount(1);
    expect(writesTo(CAPTURE_LOCATION_PATH)).toEqual([]);

    // Stands in for the browser's own question, which a test can't answer.
    await authedPage.context().grantPermissions(['geolocation']);
    await session.locationSheetButton().click();

    await expect
      .poll(() => writesTo(CAPTURE_LOCATION_PATH).length)
      .toBeGreaterThan(0);
    const [added] = writesTo(SESSION_OPS_PATH).filter(
      ({type}) => type === 'add_entry',
    );
    const {ts} = added.payload as {ts: number};
    expect(writesTo(CAPTURE_LOCATION_PATH)).toEqual([
      expect.objectContaining({
        sessionId: added.sessionId,
        timestamp: ts,
        location: expect.objectContaining({
          latitude: 10,
          longitude: 20,
        }) as unknown,
      }),
    ]);
  });

  test('the two other ways to begin are buttons of one size', async ({
    authedPage,
  }) => {
    const firstRun = new FirstRunPage(authedPage);
    const session = new SessionPage(authedPage);
    await serveFirstRun(authedPage, {
      flags: FLAGS,
      isOnboarded: true,
      preferences: {usual_drinks: PICKED},
    });
    await new HomePage(authedPage).goto();
    await expect(firstRun.firstDrinks()).toBeVisible();

    const boxes = async () => {
      const left = await firstRun.somethingElseButton().boundingBox();
      const right = await firstRun.pastNightButton().boundingBox();
      if (!left || !right) {
        throw new Error('Home shows only one of the two buttons.');
      }
      return {left, right};
    };

    const wide = await boxes();
    expect(wide.right.y).toBe(wide.left.y);
    expect(wide.right.width).toBeCloseTo(wide.left.width, 0);
    expect(wide.right.height).toBe(wide.left.height);
    expect(wide.left.height).toBeGreaterThanOrEqual(44);

    // Too narrow for both texts: one under the other, still equally wide.
    await authedPage.setViewportSize({width: 320, height: 640});
    await expect
      .poll(async () => {
        const {left, right} = await boxes();
        return right.y - left.y;
      })
      .toBeGreaterThanOrEqual(44);
    const narrow = await boxes();
    expect(narrow.right.width).toBeCloseTo(narrow.left.width, 0);

    await firstRun.somethingElseButton().click();
    await expect(session.liveScreen()).toBeVisible();
    await expect(session.lastDrinkRow()).toHaveCount(0);
  });

  test('works offline', {tag: '@dev-build'}, async ({authedPage}) => {
    const firstRun = new FirstRunPage(authedPage);
    const session = new SessionPage(authedPage);
    const {writesTo} = await serveFirstRun(authedPage, {
      flags: FLAGS,
      isOnboarded: true,
      preferences: {usual_drinks: PICKED},
    });
    await new HomePage(authedPage).goto();
    test.skip(
      !(await hasE2EHooks(authedPage)),
      'Needs a dev build (npm run web or a preview channel): the page hooks are __DEV__ only.',
    );
    await expect(firstRun.firstDrinks()).toBeVisible();
    await setForceOffline(authedPage, true);

    await firstRun.firstDrink('beer').click();

    await expect(session.liveScreen()).toBeVisible();
    await expect(session.lastDrinkRow()).toHaveCount(1);
    await expect(session.lastDrinkRow()).toContainText('Beer');
    expect(writesTo(SESSION_OPS_PATH)).toEqual([]);

    await setForceOffline(authedPage, false);
    await expect
      .poll(() => writesTo(SESSION_OPS_PATH).map(({type}) => type))
      .toEqual(['start', 'add_entry']);
  });
});

test.describe('Usual drinks in Settings', () => {
  test('changes the pick, and asks before losing a change', async ({
    authedPage,
  }) => {
    const firstRun = new FirstRunPage(authedPage);
    const {writesTo} = await serveFirstRun(authedPage, {
      flags: FLAGS,
      isOnboarded: true,
      preferences: {usual_drinks: PICKED},
    });
    await new HomePage(authedPage).goto();
    // Home comes up from the cached sign-in, before the faked account is in, and
    // the screen keeps the drinks that it opened with.
    await expect
      .poll(
        async () =>
          (await readPersistedOnyxValue(authedPage, 'preferences'))
            ?.usual_drinks,
        {message: 'the usual drinks of the faked account are stored'},
      )
      .toEqual(PICKED);
    await new TabNav(authedPage).open('Settings');
    await authedPage.getByRole('menuitem', {name: 'Preferences'}).click();
    await authedPage.getByRole('menuitem', {name: 'Your usual drinks'}).click();

    await expect(firstRun.drinkRow('wine')).toBeChecked();
    await expect(firstRun.drinkRow('beer')).toBeChecked();
    await expect(firstRun.drinkServing('wine')).toHaveText('200 ml · 12%');

    await firstRun.toggleDrink('wine');
    await firstRun.toggleDrink('cocktail');
    await authedPage
      .getByTestId('UsualDrinksScreen')
      .getByLabel('Back')
      .click();
    await expect(authedPage.getByText('Are you sure?')).toBeVisible();
    await authedPage.getByRole('button', {name: 'No', exact: true}).click();
    await expect(authedPage.getByText('Are you sure?')).toBeHidden();

    await firstRun.saveButton().click();
    await expect(firstRun.saveButton()).toBeHidden();
    // The app also writes the device's timezone there when the account has
    // another one, as on CI, so only the saves of the drinks count.
    await expect
      .poll(() =>
        writesTo(PREFERENCES_PATH).filter(write => 'usual_drinks' in write),
      )
      .toEqual([
        expect.objectContaining({
          usual_drinks: {
            order: ['beer', 'cocktail'],
            order_at: expect.any(Number) as unknown,
            servings: [],
          },
        }),
      ]);

    // Saved, so it is what the screen opens with, and leaving asks nothing.
    await authedPage.getByRole('menuitem', {name: 'Your usual drinks'}).click();
    await expect(firstRun.drinkRow('cocktail')).toBeChecked();
    await expect(firstRun.drinkRow('wine')).not.toBeChecked();
    await authedPage
      .getByTestId('UsualDrinksScreen')
      .getByLabel('Back')
      .click();
    await expect(firstRun.saveButton()).toBeHidden();
  });
});
