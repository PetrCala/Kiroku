import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {HomePage} from '../pages/HomePage';
import {DayOverviewPage, localDateString} from '../pages/DayOverviewPage';
import {SessionPage} from '../pages/SessionPage';
import {trackErrors} from '../fixtures/consoleErrors';
import {overrideRemoteFeatureFlags} from '../fixtures/featureFlags';

/**
 * Deleting a saved session from where it's listed: the row's menu and the swipe
 * under it, the undo, and the request that only leaves once the undo is off the
 * table. Creates its own session and ends by deleting it for good. Deleting from
 * a card is in `own-sessions.spec.ts`.
 */
test.describe('deleting a session', () => {
  async function saveSessionToday(page: Page): Promise<string> {
    const homePage = new HomePage(page);
    const session = new SessionPage(page);
    await homePage.goto();
    await expect(homePage.screen()).toBeVisible();
    await session.startLiveSession();
    const sessionId = session.currentSessionId();
    await session.logOneDrink();
    await session.save();
    return sessionId;
  }

  test('the menu deletes at once, undo brings it back, and the swipe deletes for good', async ({
    authedPage: page,
  }) => {
    const errors = trackErrors(page);
    const homePage = new HomePage(page);
    const dayOverview = new DayOverviewPage(page);
    const session = new SessionPage(page);
    const deletesSent: string[] = [];
    page.on('request', request => {
      if (request.url().includes('/v1/sessions/delete')) {
        deletesSent.push(request.postData() ?? '');
      }
    });

    // Only the list of days has rows to swipe, and only without the feed.
    await overrideRemoteFeatureFlags(page, {SESSION_FEED: false});
    const sessionId = await saveSessionToday(page);
    await page.goBack();
    await expect(homePage.screen()).toBeVisible();
    await dayOverview.openDay(localDateString());
    const tile = await dayOverview.revealSessionTile(sessionId);

    // "More" opens the menu, which deletes without asking.
    await dayOverview.sessionMenuButton(sessionId).click();
    await session.menuRow('Delete session').click();
    await expect(tile).toHaveCount(0);
    await expect(session.deletedBar()).toBeVisible();

    // Nothing has been sent yet, so undoing it is all local.
    await session.undoDeleteButton().click();
    await expect(session.deletedBar()).toBeHidden();
    await dayOverview.revealSessionTile(sessionId);
    expect(deletesSent).toEqual([]);

    // A swipe uncovers the buttons and does nothing else, however far it goes.
    await dayOverview.dragSessionTile(sessionId, -300);
    await expect(dayOverview.swipeAction(sessionId, 'edit')).toBeVisible();
    await expect(dayOverview.swipeAction(sessionId, 'delete')).toBeVisible();
    await expect(dayOverview.screen()).toBeVisible();
    // Dragging it back puts them away, and doesn't leave the screen.
    await dayOverview.dragSessionTile(sessionId, 200);
    await expect(dayOverview.swipeAction(sessionId, 'delete')).toHaveCount(0);
    await expect(dayOverview.screen()).toBeVisible();

    await dayOverview.dragSessionTile(sessionId, -120);
    const deleted = session.waitForSessionDelete();
    await dayOverview.swipeAction(sessionId, 'delete').click();
    await expect(tile).toHaveCount(0);
    await expect(session.deletedBar()).toBeVisible();
    await deleted;
    await expect(session.deletedBar()).toBeHidden();
    await expect(tile).toHaveCount(0);
    expect(deletesSent).toHaveLength(1);

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test("deleting from the session's page closes it and can be undone from Home", async ({
    authedPage: page,
  }) => {
    const homePage = new HomePage(page);
    const session = new SessionPage(page);
    const sessionId = await saveSessionToday(page);
    await expect(session.summaryScreen()).toBeVisible();

    await session.summaryMenuButton().click();
    await session.menuRow('Delete session').click();
    await expect(session.summaryScreen()).toBeHidden();
    await expect(homePage.screen()).toBeVisible();
    await session.undoDeleteButton().click();

    // It's the latest session again, so that's what Home opens.
    await homePage.openLastSession();
    expect(session.currentSessionId()).toBe(sessionId);

    // Its edit screen deletes the same way: no question, and back to Home.
    await session.openEditFromSummary();
    await session.discardAndConfirm();
    await expect(homePage.screen()).toBeVisible();
  });
});
