import {test, expect} from '../fixtures/sessionCleanup';
import {trackErrors} from '../fixtures/consoleErrors';
import {overrideRemoteFeatureFlags} from '../fixtures/featureFlags';
import {DayOverviewPage, localDateString} from '../pages/DayOverviewPage';
import {HomePage} from '../pages/HomePage';
import {SessionPage} from '../pages/SessionPage';

/**
 * The list of all of the user's own sessions (docs/session-feed.md, 9), which a
 * day in their calendar opens while `SESSION_FEED` is on: it lands on the day,
 * searches, and deletes from a card's menu with the usual undo. What a search
 * finds is left to the unit test. The flag is turned on through the app-open
 * response, never in the shared dev RTDB.
 */
test('a day in the calendar opens all of your sessions, to search and delete from', async ({
  authedPage: page,
  sessionCleanup,
}) => {
  const errors = trackErrors(page);
  const homePage = new HomePage(page);
  const dayOverview = new DayOverviewPage(page);
  const session = new SessionPage(page);
  await overrideRemoteFeatureFlags(page, {SESSION_FEED: true});

  await homePage.goto();
  await expect(homePage.screen()).toBeVisible();
  await session.startLiveSession();
  const sessionId = session.currentSessionId();
  sessionCleanup.add(sessionId);
  await session.logOneDrink();
  await session.save();
  await page.goBack();
  await expect(homePage.screen()).toBeVisible();

  await dayOverview.openDay(localDateString());
  const card = await dayOverview.revealSessionTile(sessionId);
  await expect(card).toHaveAttribute(
    'data-testid',
    `session-feed-card-${sessionId}`,
  );

  const day = (await card.innerText()).match(/· (\w+ \d+)/)?.[1] ?? '';
  expect(day).not.toBe('');

  // Nothing is called this, so nothing is left.
  await dayOverview.searchField().fill('qxzv');
  await expect(dayOverview.noMatches()).toBeVisible();
  await expect(card).toHaveCount(0);
  // It's found by the day on its card, which is the account's and around
  // midnight not this machine's.
  await dayOverview.searchField().fill(day);
  await dayOverview.revealSessionTile(sessionId);
  await expect(dayOverview.noMatches()).toBeHidden();
  // Without a search the list is back at the day.
  await dayOverview.searchField().fill('');
  await dayOverview.revealSessionTile(sessionId);

  await dayOverview.sessionMenuButton(sessionId).click();
  await session.menuRow('Delete session').click();
  await expect(card).toHaveCount(0);
  await expect(session.deletedBar()).toBeVisible();
  await session.undoDeleteButton().click();
  await expect(session.deletedBar()).toBeHidden();
  await dayOverview.revealSessionTile(sessionId);

  expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
    [],
  );
});
