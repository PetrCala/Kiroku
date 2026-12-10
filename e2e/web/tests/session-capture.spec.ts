import {test, expect} from '../fixtures/auth';
import {HomePage} from '../pages/HomePage';
import {SessionPage} from '../pages/SessionPage';
import {trackErrors} from '../fixtures/consoleErrors';
import {hasE2EHooks} from '../fixtures/e2eHooks';

/**
 * The capture screen: what a schema 2 session's live and edit screen looks
 * like once the capture UI is on (`SESSIONS_V2_SCHEMA`). The flag ships off,
 * so each test turns it on for its page load through the dev hooks and skips
 * on builds without them.
 *
 * Every test discards the session it starts, so the shared dev account does
 * not accumulate sessions.
 */
test.describe('session capture screen', () => {
  test('keeps the name, End and the session details in one header row', async ({
    authedPage,
  }) => {
    const errors = trackErrors(authedPage);
    const homePage = new HomePage(authedPage);
    const session = new SessionPage(authedPage);

    await homePage.goto();
    await expect(homePage.screen()).toBeVisible();
    test.skip(
      !(await hasE2EHooks(authedPage)),
      'Needs a dev build (npm run web or a preview channel): the page hooks are __DEV__ only.',
    );
    await authedPage.evaluate(() => {
      window.kirokuE2E?.setFeatureFlag('SESSIONS_V2_SCHEMA', true);
    });

    await session.startLiveSession();

    // The header names the session and carries the action that ends it. The
    // legacy screen's bottom bar is gone with it.
    await expect(authedPage.getByTestId('session-name-heading')).toHaveText(
      /\S/,
    );
    await expect(session.saveButton()).toHaveText('End');
    await expect(session.menuButton()).toBeVisible();
    await expect(session.discardButton()).toHaveCount(0);

    // A logged drink shows in the summary row: the units move and its type
    // gets a count.
    const unitsBefore = Number(await session.totalUnits().innerText());
    const addButtonId = await session
      .firstAddDrinkButton()
      .getAttribute('data-testid');
    const drinkKey = (addButtonId ?? '').replace('add-drink-', '');
    await session.logOneDrink();
    await expect
      .poll(async () => Number(await session.totalUnits().innerText()))
      .toBeGreaterThan(unitsBefore);
    await expect(session.tally(drinkKey)).toBeVisible();
    await expect(session.saveButton()).toBeEnabled();

    // Everything that is not a drink waits behind the header's "...". A live
    // session's day and timezone are not editable, so those rows are absent.
    await session.menuButton().click();
    await expect(session.menuSheet()).toBeVisible();
    for (const row of [
      'Name',
      'Note',
      'Start and end time',
      'Private',
      'Blackout',
    ]) {
      await expect(session.menuRow(row)).toBeVisible();
    }
    await expect(session.menuRow('Date')).toHaveCount(0);
    await expect(session.menuRow('Timezone')).toHaveCount(0);

    // Discarding goes through the same sheet, then the usual confirmation.
    const deleted = authedPage.waitForResponse(
      response =>
        response.url().includes('/v1/sessions/delete') && response.ok(),
    );
    await session.discardMenuRow().click();
    await session.confirmYesButton().click();
    await deleted;
    await expect(homePage.screen()).toBeVisible();
    await expect(session.liveScreen()).toBeHidden();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });
});
