import type {Locator, Page} from '@playwright/test';

/**
 * Page Object for groups ("Crews"): the strip and the invite rows on the
 * Friends tab, the group's page and the screens around it.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class GroupsPage {
  constructor(private readonly page: Page) {}

  id(testID: string | RegExp): Locator {
    return this.page.getByTestId(testID);
  }

  strip(): Locator {
    return this.id('groups-strip');
  }

  firstGroupLine(): Locator {
    return this.id('groups-start-first');
  }

  groupScreen(): Locator {
    return this.id('GroupScreen');
  }

  /** The sessions on a group's page */
  feedCards(): Locator {
    return this.id('group-page').getByTestId(/^session-feed-card-/);
  }

  /** Whose rows these are, in the order they're shown */
  private async rowIDs(within: Locator, prefix: string): Promise<string[]> {
    const rows = within.getByTestId(new RegExp(`^${prefix}`));
    const testIDs = await rows.evaluateAll(elements =>
      elements.map(element => element.getAttribute('data-testid') ?? ''),
    );
    return testIDs.map(testID => testID.replace(prefix, ''));
  }

  /** The month's rows on a group's page */
  monthRowIDs(): Promise<string[]> {
    return this.rowIDs(this.id('group-month'), 'group-month-row-');
  }

  /** The rows on the card of a group's statistics */
  statisticsRowIDs(): Promise<string[]> {
    return this.rowIDs(
      this.id('group-statistics-card'),
      'group-statistics-row-',
    );
  }

  /** The sheet with the user and one other person side by side */
  pairSheet(): Locator {
    return this.id('group-statistics-sheet');
  }

  /** Somebody's row on one card of the two side by side */
  pairRow(within: Locator, figure: string, userID: string): Locator {
    return within
      .getByTestId(`group-statistics-pair-${figure}`)
      .getByTestId(`group-statistics-pair-row-${userID}`);
  }

  /** An item of the menu on a member's row */
  menuItem(name: string): Locator {
    return this.page.getByRole('menuitem', {name, exact: true});
  }

  /** A button of the question that's up */
  confirm(name: string): Locator {
    return this.page.getByRole('button', {name, exact: true}).last();
  }

  backFrom(screenTestID: string): Locator {
    return this.id(screenTestID).getByRole('button', {name: 'Back'});
  }
}
