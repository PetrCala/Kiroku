import type {Locator, Page} from '@playwright/test';

/**
 * Page Object for the Friends (Social) tab: a header with "Add friends" and
 * under it one scrolling list (a requests row when a request waits, friends in
 * a live session, then everyone else).
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class FriendsPage {
  constructor(private readonly page: Page) {}

  // The Social tab root (`SocialScreen.displayName`).
  screen(): Locator {
    return this.page.getByTestId('SocialScreen');
  }

  // The header's way into the Add friends hub (`socialScreen.addFriends`). It
  // is always there, however many friends the account has.
  addFriendsButton(): Locator {
    return this.screen().getByRole('button', {name: 'Add friends'});
  }

  // The friend list itself (`friendListScreen.userList`). It renders once the
  // cold load is over, with friends or with the empty state inside it.
  friendList(): Locator {
    return this.screen().getByLabel('The list of your friends');
  }

  // The magnifier on the "Friends" heading. Only lists long enough to need a
  // search have it (`CONST.FRIEND_LIST_SEARCH_MIN_FRIENDS`).
  openSearchButton(): Locator {
    return this.page.getByTestId('friends-open-search');
  }

  // The search field that opens in place of the "Friends" heading
  // (placeholder = `friendListScreen.searchYourFriendList`).
  searchInput(): Locator {
    return this.page.getByPlaceholder('Search your friend list');
  }

  // The row that shows while a received friend request waits.
  friendRequestsRow(): Locator {
    return this.page.getByTestId('friends-requests-row');
  }

  // The friend requests screen (`FriendRequestScreen.displayName`).
  friendRequestsScreen(): Locator {
    return this.page.getByTestId('FriendRequestScreen');
  }

  // Empty-state copy when the account has no friends
  // (`socialScreen.noFriendsYet`). One of this or a populated list is always the
  // resolved state.
  noFriendsInfo(): Locator {
    return this.page.getByText('No friends yet', {exact: true});
  }
}
