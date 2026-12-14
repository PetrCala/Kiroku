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
  test('renames in the header, asks before ending, and keeps details on a tab', async ({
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
    // legacy screen's bottom bar is gone with it, and so is the "..." menu.
    await expect(session.nameHeading()).toHaveText(/\S/);
    await expect(session.saveButton()).toHaveText('End session');
    await expect(session.addTab()).toHaveAttribute('aria-selected', 'true');
    await expect(session.discardButton()).toHaveCount(0);

    // The name is renamed where it stands: a press opens a field holding it,
    // and Enter keeps what was typed.
    await session.nameButton().click();
    await expect(session.nameInput()).toBeFocused();
    await session.nameInput().fill('Pub quiz');
    await session.nameInput().press('Enter');
    await expect(session.nameInput()).toHaveCount(0);
    await expect(session.nameHeading()).toHaveText('Pub quiz');

    // Escape leaves the field without the change.
    await session.nameButton().click();
    await session.nameInput().fill('Something else');
    await session.nameInput().press('Escape');
    await expect(session.nameHeading()).toHaveText('Pub quiz');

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

    // Ending asks once. "Keep going" leaves the session running.
    await session.saveButton().click();
    await expect(session.keepGoingButton()).toBeVisible();
    await session.keepGoingButton().click();
    await expect(session.keepGoingButton()).toBeHidden();
    await expect(session.liveScreen()).toBeVisible();

    // Everything that is not a drink has the second tab. A live session's
    // day and timezone are not editable, so those rows are absent, and the
    // name is not repeated there.
    await session.detailsTab().click();
    await expect(session.detailsPanel()).toBeVisible();
    await expect(session.addPanel()).toBeHidden();
    for (const row of ['Note', 'Start and end time', 'Private', 'Blackout']) {
      await expect(session.detailsRow(row)).toBeVisible();
    }
    await expect(session.detailsRow('Name')).toHaveCount(0);
    await expect(session.detailsRow('Date')).toHaveCount(0);
    await expect(session.detailsRow('Timezone')).toHaveCount(0);

    // Back on the first tab, the drink is still there.
    await session.addTab().click();
    await expect(session.tally(drinkKey)).toBeVisible();

    // Discarding goes through the Details tab, then the usual confirmation.
    const deleted = authedPage.waitForResponse(
      response =>
        response.url().includes('/v1/sessions/delete') && response.ok(),
    );
    await session.detailsTab().click();
    await session.discardDetailsRow().click();
    await session.confirmYesButton().click();
    await deleted;
    await expect(homePage.screen()).toBeVisible();
    await expect(session.liveScreen()).toBeHidden();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('logs a drink per tap from the bar, and any serving from All', async ({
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

    // Four usual types, "All", and the big button, which offers the first
    // usual until the session has a drink to repeat.
    await expect(session.usualButtons()).toHaveCount(4);
    await expect(session.allDrinksButton()).toBeVisible();
    const usualIds = await session
      .usualButtons()
      .evaluateAll(buttons =>
        buttons.map(button => button.getAttribute('data-testid') ?? ''),
      );
    const [firstUsual, secondUsual] = usualIds.map(id =>
      id.replace('add-drink-', ''),
    );
    await expect(session.sameAgainButton()).toBeVisible();

    // One tap on a usual logs one drink of that type, and the big button
    // becomes "that one again".
    await session.usualButton(secondUsual).click();
    await expect(session.tally(secondUsual)).toHaveText('1');
    const secondUsualName = await session.sameAgainName().innerText();
    await session.sameAgainButton().click();
    await expect(session.tally(secondUsual)).toHaveText('2');

    // "All" logs any serving of any type on one tap and closes. The serving
    // sticks: the type's usual button and the big button now add it too.
    await session.allDrinksButton().click();
    await expect(session.allDrinksSheet()).toBeVisible();
    await expect(session.whenChoice(0)).toBeVisible();
    const serving = (await session.servingButton(firstUsual, 2).innerText())
      .trim()
      .replace(/\s*\n\s*/, ', ');
    await session.servingButton(firstUsual, 2).click();
    await expect(session.allDrinksSheet()).toBeHidden();
    await expect(session.tally(firstUsual)).toHaveText('1');
    await expect(session.sameAgainName()).not.toHaveText(secondUsualName);
    await expect(session.sameAgainServing()).toHaveText(serving);
    await expect(session.usualButton(firstUsual)).toContainText(serving);

    await session.sameAgainButton().click();
    await expect(session.tally(firstUsual)).toHaveText('2');

    // The order of the usuals did not move while drinks were logged.
    expect(
      await session
        .usualButtons()
        .evaluateAll(buttons =>
          buttons.map(button => button.getAttribute('data-testid') ?? ''),
        ),
    ).toEqual(usualIds);

    await session.discardAndConfirm();
    await expect(homePage.screen()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('keeps the last three drinks in sight, and the rest behind a door', async ({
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
    const usualId = await session
      .usualButtons()
      .first()
      .getAttribute('data-testid');
    const drinkKey = (usualId ?? '').replace('add-drink-', '');

    // Up to three drinks, every one is on the screen and there is no door.
    await session.usualButton(drinkKey).click();
    await session.sameAgainButton().click();
    await session.sameAgainButton().click();
    await expect(session.drinkRows()).toHaveCount(3);
    await expect(session.drinksDoor()).toHaveCount(0);

    // The fourth pushes the oldest out of sight and brings the door.
    await session.sameAgainButton().click();
    await expect(session.tally(drinkKey)).toHaveText('4');
    await expect(session.drinkRows()).toHaveCount(3);
    await expect(session.drinksDoor()).toHaveText('All 4');

    // Behind it is the whole session. A drink picked there opens in its own
    // sheet once the list has closed, and can be removed from it.
    await session.drinksDoor().click();
    await expect(session.drinksSheet()).toBeVisible();
    await expect(session.drinksSheetRows()).toHaveCount(4);
    await session.drinksSheetRows().first().click();
    await expect(session.drinksSheet()).toBeHidden();
    await expect(session.drinkSheet()).toBeVisible();
    await session.drinkSheetRemoveButton().click();
    await expect(session.drinkSheet()).toBeHidden();
    await expect(session.tally(drinkKey)).toHaveText('3');
    await expect(session.removedDrinkToast()).toBeVisible();

    // Three drinks are left, so all of them show and the door is gone.
    await expect(session.drinkRows()).toHaveCount(3);
    await expect(session.drinksDoor()).toHaveCount(0);

    await session.discardAndConfirm();
    await expect(homePage.screen()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('opens a drink to change it, and removes one by swipe with an undo', async ({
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
    const usualId = await session
      .usualButtons()
      .first()
      .getAttribute('data-testid');
    const drinkKey = (usualId ?? '').replace('add-drink-', '');
    await session.usualButton(drinkKey).click();
    await session.sameAgainButton().click();
    await expect(session.drinkRows()).toHaveCount(2);
    await expect(session.tally(drinkKey)).toHaveText('2');

    // A tap opens the one sheet with everything about that drink. A choice
    // applies as it is tapped: "How many" moves the count behind the sheet.
    await session.drinkRows().last().click();
    await expect(session.drinkSheet()).toBeVisible();
    await session.drinkSheetChoice('count', 3).click();
    await expect(session.tally(drinkKey)).toHaveText('4');
    await session.drinkSheetChoice('serving', 1).click();
    await session.drinkSheetChoice('when', 1).click();
    await session.drinkSheetDoneButton().click();
    await expect(session.drinkSheet()).toBeHidden();
    // Fifteen minutes earlier puts it before the other drink.
    await expect(session.drinkRows().first()).toContainText('x3');

    // A short drag neither removes the drink nor opens it.
    await session.swipeRowLeft(session.drinkRows().first(), 60);
    await expect(session.drinkRows()).toHaveCount(2);
    await expect(session.drinkSheet()).toBeHidden();

    // A full swipe removes it at once, and Undo puts it back as it was.
    await session.swipeRowLeft(session.drinkRows().first());
    await expect(session.drinkRows()).toHaveCount(1);
    await expect(session.tally(drinkKey)).toHaveText('1');
    await expect(session.removedDrinkToast()).toBeVisible();
    await session.undoRemoveButton().click();
    await expect(session.removedDrinkToast()).toHaveCount(0);
    await expect(session.drinkRows()).toHaveCount(2);
    await expect(session.drinkRows().first()).toContainText('x3');
    await expect(session.tally(drinkKey)).toHaveText('4');

    // The sheet's own button removes a drink too, with the same undo offer.
    await session.drinkRows().first().click();
    await session.drinkSheetRemoveButton().click();
    await expect(session.drinkSheet()).toBeHidden();
    await expect(session.drinkRows()).toHaveCount(1);
    await expect(session.removedDrinkToast()).toBeVisible();

    await session.discardAndConfirm();
    await expect(homePage.screen()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });
});
