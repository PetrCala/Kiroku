import {test, expect} from '../fixtures/auth';
import {HomePage} from '../pages/HomePage';
import {TabNav} from '../pages/TabNav';
import {FriendsPage} from '../pages/FriendsPage';
import {trackErrors} from '../fixtures/consoleErrors';

/**
 * The Friends tab is a recurring source of first-run/empty-state races (the
 * friends list once flashed "no friends" on a cold boot). These specs assert
 * the tab settles into a determinate, console-clean state and that friend
 * requests, which are a screen of their own, open from a link -- independent
 * of how many friends the dev test account happens to have.
 */
test.describe('friends tab', () => {
  test('renders the friend list', async ({authedPage}) => {
    const errors = trackErrors(authedPage);
    const homePage = new HomePage(authedPage);
    const tabNav = new TabNav(authedPage);
    const friends = new FriendsPage(authedPage);

    await homePage.goto();
    await expect(homePage.screen()).toBeVisible();

    await tabNav.open('Friends');
    await expect(friends.screen()).toBeVisible();
    await expect(friends.addFriendsButton()).toBeVisible();

    // The list replaces the cold-load placeholders once it has settled, with
    // friends or the empty state in it, so it is a stable signal the content
    // mounted (vs. spinning forever) regardless of the account's friend count.
    await expect(friends.friendList()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('opens friend requests from a notification link', async ({
    authedPage,
  }) => {
    const homePage = new HomePage(authedPage);
    const friends = new FriendsPage(authedPage);

    await homePage.goto();
    await expect(homePage.screen()).toBeVisible();

    // What a tapped friend-request notification opens. Requests were a tab of
    // the Friends screen once; the link now lands on their own screen.
    await authedPage.goto('/social?tab=friendRequests');
    await expect(friends.friendRequestsScreen()).toBeVisible();
  });
});
