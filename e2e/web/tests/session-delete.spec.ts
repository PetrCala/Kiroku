import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {HomePage} from '../pages/HomePage';
import {SessionPage} from '../pages/SessionPage';

/**
 * Deleting a saved session from its own page: no question, and the undo on Home.
 * Creates its own session and ends by deleting it for good. Deleting from a card
 * is in `own-sessions.spec.ts`.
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
