import type {Locator} from '@playwright/test';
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
 * Every test discards the session it starts, so the test account does
 * not accumulate sessions.
 */
test.describe('session capture screen', {tag: '@dev-build'}, () => {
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
    const drinkKey = await session.selectedDrinkKey();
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
    await session.confirmDiscardButton().click();
    await deleted;
    await expect(homePage.screen()).toBeVisible();
    await expect(session.liveScreen()).toBeHidden();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('moves between the tabs under the finger', async ({authedPage}) => {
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
    await expect(session.addTab()).toHaveAttribute('aria-selected', 'true');
    // Built, but out of sight and out of reach until it is needed.
    await expect(session.detailsPanel()).toBeAttached();
    await expect(session.detailsPanel()).toBeHidden();
    const width = authedPage.viewportSize()?.width ?? 0;
    const panelLeft = async (panel: Locator) =>
      (await panel.boundingBox())?.x ?? Number.NaN;

    // Both tabs are on screen while the finger is down, side by side.
    await session.dragTabs(session.addDrinkButton(), -180);
    await expect(session.detailsPanel()).toBeVisible();
    const addLeft = await panelLeft(session.addPanel());
    expect(addLeft).toBeLessThan(-100);
    expect(addLeft).toBeGreaterThan(-181);
    expect(await panelLeft(session.detailsPanel())).toBeCloseTo(
      addLeft + width,
      0,
    );
    await expect(session.addTab()).toHaveAttribute('aria-selected', 'true');

    // Letting go there takes the swipe the rest of the way, and doesn't press
    // the button it started on.
    await authedPage.mouse.up();
    await expect(session.detailsTab()).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => panelLeft(session.detailsPanel())).toBe(0);
    await expect(session.addPanel()).toBeHidden();

    // A short drag that stops before it is let go slides back, and doesn't open
    // the row it started on either.
    await session.dragTabs(session.detailsRow('Note'), 90);
    await expect(session.addPanel()).toBeVisible();
    await authedPage.waitForTimeout(300);
    await authedPage.mouse.up();
    await expect.poll(() => panelLeft(session.detailsPanel())).toBe(0);
    await expect(session.detailsTab()).toHaveAttribute('aria-selected', 'true');
    await expect(session.addPanel()).toBeHidden();
    await expect(session.liveScreen()).toBeVisible();

    // A longer one goes back to the first tab, whose wheel still turns.
    await session.dragTabs(session.detailsRow('Note'), 220);
    await authedPage.mouse.up();
    await expect(session.addTab()).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => panelLeft(session.addPanel())).toBe(0);
    await expect(session.detailsPanel()).toBeHidden();
    await expect(session.lastDrinkRow()).toHaveCount(0);
    const drinkKey = await session.selectedDrinkKey();
    await session.turnWheel(1);
    await expect.poll(() => session.selectedDrinkKey()).not.toBe(drinkKey);

    await session.discardAndConfirm();
    await expect(homePage.screen()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('picks a drink on the wheel, sets its serving, and adds it with one button', async ({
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

    // With nothing to repeat yet, the wheel starts on the first drink of the
    // user's own order.
    const drinkKeys = await session.wheelDrinkKeys();
    expect(drinkKeys.length).toBeGreaterThan(3);
    const [first, second] = drinkKeys;
    const last = drinkKeys[drinkKeys.length - 1];
    expect(await session.selectedDrinkKey()).toBe(first);

    // One tap adds one drink, and the wheel stays put, so the next tap adds
    // the same again. The wheel's row counts them.
    await session.addDrinkButton().click();
    await expect(session.tally(first)).toHaveText('1');
    await session.addDrinkButton().click();
    await expect(session.tally(first)).toHaveText('2');
    await expect(session.wheelTally(first)).toHaveText('2');
    expect(await session.selectedDrinkKey()).toBe(first);

    // A tap on a row turns the wheel to it. A stepper moves one side of the
    // serving and leaves the other, and the drink is logged as shown.
    await session.pickDrink(second);
    await session.openServingDetails();
    const size = await session.servingValue('size').innerText();
    const strength = await session.servingValue('strength').innerText();
    const direction = (await session.servingStep('size', 'less').isEnabled())
      ? 'less'
      : 'more';
    await session.servingStep('size', direction).click();
    await expect(session.servingValue('size')).not.toHaveText(size);
    await expect(session.servingValue('strength')).toHaveText(strength);
    const steppedSize = await session.servingValue('size').innerText();
    await session.addDrinkButton().click();
    await expect(session.tally(second)).toHaveText('1');
    await expect(session.lastDrinkRow()).toContainText(steppedSize);

    // The serving sticks to its drink: away and back, it is still there.
    await session.pickDrink(first);
    await session.pickDrink(second);
    await expect(session.servingValue('size')).toHaveText(steppedSize);

    // A drag turns the wheel too, and it goes round: one row back from the
    // first drink is the last one.
    await session.pickDrink(first);
    await session.turnWheel(-1);
    expect(await session.selectedDrinkKey()).toBe(last);
    await session.turnWheel(1);
    expect(await session.selectedDrinkKey()).toBe(first);

    // Every row's icon and name sit on the wheel's centre line, and stay on
    // it mid-turn: a row grows as it comes to the middle, but not sideways.
    const expectLabelsCentred = async () => {
      const offsets = Object.values(await session.wheelLabelOffsets());
      expect(offsets.length).toBeGreaterThan(2);
      expect(Math.max(...offsets.map(Math.abs))).toBeLessThanOrEqual(1);
    };
    await expectLabelsCentred();
    await session.turnWheel(2, expectLabelsCentred);
    await session.turnWheel(-2, expectLabelsCentred);

    await session.discardAndConfirm();
    await expect(homePage.screen()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('keeps the last drink in sight, and the rest behind a door', async ({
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
    const drinkKey = await session.selectedDrinkKey();

    // The list has its full height from the start, so the panel that adds
    // drinks keeps its place and size at every count. The screen slides in
    // sideways, so only the vertical is read.
    const panelFrame = async () => {
      const box = await session.addDrinkPanel().boundingBox();
      return {y: box?.y, height: box?.height};
    };
    const emptyFrame = await panelFrame();

    // The first drink is on the screen and there is no door.
    await session.addDrinkButton().click();
    await expect(session.lastDrinkRow()).toHaveCount(1);
    await expect(session.drinksDoor()).toHaveCount(0);
    expect(await panelFrame()).toEqual(emptyFrame);

    // Every one after it takes that one's place, with the rest behind the door.
    for (let drinks = 2; drinks <= 4; drinks++) {
      await session.addDrinkButton().click();
      await expect(session.drinksDoor()).toHaveText(`All ${drinks}`);
      await expect(session.lastDrinkRow()).toHaveCount(1);
      expect(await panelFrame()).toEqual(emptyFrame);
    }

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

    // A drink swiped away makes room for the one before it, and the last one
    // to go leaves its room behind.
    for (let left = 2; left >= 0; left--) {
      await session.swipeRowLeft(session.lastDrinkRow());
      await expect(session.tally(drinkKey)).toHaveCount(left > 0 ? 1 : 0);
      await expect(session.lastDrinkRow()).toHaveCount(left > 0 ? 1 : 0);
      if (left > 0) {
        await expect(session.tally(drinkKey)).toHaveText(String(left));
      }
      await expect(session.drinksDoor()).toHaveCount(left > 1 ? 1 : 0);
      await expect(session.removedDrinkToast()).toBeVisible();
      expect(await panelFrame()).toEqual(emptyFrame);
    }

    await session.discardAndConfirm();
    await expect(homePage.screen()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('removes drinks by swipe in the sheet of every drink, with the undo in it', async ({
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
    const drinkKey = await session.selectedDrinkKey();
    for (let drinks = 1; drinks <= 5; drinks++) {
      await session.addDrinkButton().click();
      await expect(session.tally(drinkKey)).toHaveText(String(drinks));
    }
    await session.drinksDoor().click();
    await expect(session.drinksSheetRows()).toHaveCount(5);

    // A short drag neither removes the drink nor opens it.
    await session.swipeRowLeft(session.drinksSheetRows().first(), 60);
    await expect(session.drinksSheetRows()).toHaveCount(5);
    await expect(session.drinksSheet()).toBeVisible();
    await expect(session.drinkSheet()).toBeHidden();

    // A full swipe removes it. There is one offer to undo, and it is in the
    // sheet, not on the screen under it.
    await session.swipeRowLeft(session.drinksSheetRows().first());
    await expect(session.drinksSheetRows()).toHaveCount(4);
    await expect(session.removedDrinkToast()).toHaveCount(1);
    await expect(
      session.drinksSheet().getByTestId('session-undo-toast'),
    ).toBeVisible();
    await session.undoRemoveButton().click();
    await expect(session.removedDrinkToast()).toHaveCount(0);
    await expect(session.drinksSheetRows()).toHaveCount(5);
    await expect(session.tally(drinkKey)).toHaveText('5');

    // Closing the sheet leaves the offer on the screen.
    await session.swipeRowLeft(session.drinksSheetRows().first());
    await expect(session.drinksSheetRows()).toHaveCount(4);
    await session.drinksSheetCloseButton().click();
    await expect(session.drinksSheet()).toBeHidden();
    await expect(session.removedDrinkToast()).toHaveCount(1);
    await session.undoRemoveButton().click();
    await expect(session.tally(drinkKey)).toHaveText('5');

    // With its last drink gone, the sheet closes on its own.
    await session.drinksDoor().click();
    await expect(session.drinksSheetRows()).toHaveCount(5);
    for (let left = 4; left >= 0; left--) {
      await session.swipeRowLeft(session.drinksSheetRows().first());
      await expect(session.drinksSheetRows()).toHaveCount(left);
    }
    await expect(session.drinksSheet()).toBeHidden();
    await expect(session.removedDrinkToast()).toHaveCount(1);
    await expect(session.lastDrinkRow()).toHaveCount(0);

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
    const drinkKey = await session.selectedDrinkKey();
    await session.addDrinkButton().click();
    await session.addDrinkButton().click();
    await expect(session.tally(drinkKey)).toHaveText('2');

    // A tap opens the one sheet with everything about that drink. A choice
    // applies as it is tapped: "How many" moves the count behind the sheet.
    await session.lastDrinkRow().click();
    await expect(session.drinkSheet()).toBeVisible();
    await session.drinkSheetChoice('count', 3).click();
    await expect(session.tally(drinkKey)).toHaveText('4');
    await session.drinkSheetChoice('serving', 1).click();
    await session.drinkSheetDoneButton().click();
    await expect(session.drinkSheet()).toBeHidden();
    await expect(session.lastDrinkRow()).toContainText('x3');

    // A short drag neither removes the drink nor opens it.
    await session.swipeRowLeft(session.lastDrinkRow(), 60);
    await expect(session.tally(drinkKey)).toHaveText('4');
    await expect(session.lastDrinkRow()).toContainText('x3');
    await expect(session.drinkSheet()).toBeHidden();

    // A full swipe removes it at once, and Undo puts it back as it was.
    await session.swipeRowLeft(session.lastDrinkRow());
    await expect(session.tally(drinkKey)).toHaveText('1');
    await expect(session.lastDrinkRow()).not.toContainText('x3');
    await expect(session.removedDrinkToast()).toBeVisible();
    await session.undoRemoveButton().click();
    await expect(session.removedDrinkToast()).toHaveCount(0);
    await expect(session.tally(drinkKey)).toHaveText('4');
    await expect(session.lastDrinkRow()).toContainText('x3');

    // Fifteen minutes earlier puts it before the other drink, which is the
    // last one from then on. The moved one is behind the door.
    await session.lastDrinkRow().click();
    await session.drinkSheetChoice('when', 1).click();
    await session.drinkSheetDoneButton().click();
    await expect(session.drinkSheet()).toBeHidden();
    await expect(session.lastDrinkRow()).not.toContainText('x3');
    await session.drinksDoor().click();
    await expect(session.drinksSheetRows().first()).toContainText('x3');
    await session.drinksSheetCloseButton().click();
    await expect(session.drinksSheet()).toBeHidden();

    // The sheet's own button removes a drink too, with the same undo offer.
    await session.lastDrinkRow().click();
    await session.drinkSheetRemoveButton().click();
    await expect(session.drinkSheet()).toBeHidden();
    await expect(session.tally(drinkKey)).toHaveText('3');
    await expect(session.lastDrinkRow()).toContainText('x3');
    await expect(session.removedDrinkToast()).toBeVisible();

    await session.discardAndConfirm();
    await expect(homePage.screen()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });
});
