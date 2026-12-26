import type {Locator, Page} from '@playwright/test';

/**
 * Page Object for "People you may know" on Home (docs/friend-suggestions.md),
 * behind `FRIEND_SUGGESTIONS`.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class FriendSuggestionsPage {
  constructor(private readonly page: Page) {}

  /** The whole row, with its heading. */
  row(): Locator {
    return this.page.getByTestId('friend-suggestions');
  }

  /** The strip that scrolls sideways. */
  strip(): Locator {
    return this.page.getByTestId('friend-suggestions-scroll');
  }

  /** The people's cards, left to right. */
  cards(): Locator {
    return this.strip().getByTestId(/^friend-suggestion-(?!open|add|dismiss)/);
  }

  card(userID: string): Locator {
    return this.page.getByTestId(`friend-suggestion-${userID}`);
  }

  /** What opens the profile. Its accessible name says who and why. */
  person(userID: string): Locator {
    return this.page.getByTestId(`friend-suggestion-open-${userID}`);
  }

  addButton(userID: string): Locator {
    return this.page.getByTestId(`friend-suggestion-add-${userID}`);
  }

  dismissButton(userID: string): Locator {
    return this.page.getByTestId(`friend-suggestion-dismiss-${userID}`);
  }

  /** The last card, which leads to the friend search. */
  findFriendsCard(): Locator {
    return this.page.getByTestId('friend-suggestions-find-friends');
  }

  /** The arrows for a mouse. */
  previousButton(): Locator {
    return this.page.getByTestId('friend-suggestions-previous');
  }

  nextButton(): Locator {
    return this.page.getByTestId('friend-suggestions-next');
  }

  /**
   * Scroll Home to the row. The splash has to be gone first: while it fades it
   * covers the page, and Playwright scrolls about to find a way past it, so
   * positions wouldn't be worth comparing.
   */
  async bringIntoView(): Promise<void> {
    await this.page.locator('#splash').waitFor({state: 'hidden'});
    await this.row().scrollIntoViewIfNeeded();
  }

  /** How far the strip is scrolled. */
  offset(): Promise<number> {
    return this.strip().evaluate(element => element.scrollLeft);
  }

  /** The row's "..." */
  menuButton(): Locator {
    return this.page.getByTestId('friend-suggestions-menu');
  }

  /** Pick something from the row's "..." menu. */
  async chooseFromMenu(name: string): Promise<void> {
    await this.menuButton().click();
    await this.page.getByText(name, {exact: true}).click();
  }
}
