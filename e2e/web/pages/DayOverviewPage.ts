import type {Locator, Page} from '@playwright/test';

/** Local calendar day (`YYYY-MM-DD`) for the machine running the test. */
export function localDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Page Object for the Day Overview screen (`DayOverviewScreen.displayName`),
 * reached by tapping a day cell in the Home compact calendar. It lists all of
 * the user's sessions as the cards of the Home feed, under a search.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class DayOverviewPage {
  constructor(private readonly page: Page) {}

  // A calendar day cell on Home. testID `calendar-day-<YYYY-MM-DD>` was added to
  // `DayComponent` so a specific (e.g. today's) cell can be tapped without
  // relying on the bare day-number text, which is ambiguous across the grid.
  dayCell(dateString: string): Locator {
    return this.page.getByTestId(`calendar-day-${dateString}`);
  }

  screen(): Locator {
    return this.page.getByTestId('Day Overview Screen');
  }

  // A session's card, by the testID that carries its id: its accessible name
  // says what a person would, and two sessions of a day can share that. Within
  // the screen, because Home stays mounted under it and its feed can hold a
  // card of the same session.
  sessionTile(sessionId: string): Locator {
    return this.screen().getByTestId(`session-feed-card-${sessionId}`);
  }

  // "More" on a tile. Its rows are `SessionPage.menuRow`.
  sessionMenuButton(sessionId: string): Locator {
    return this.screen().getByTestId(`session-feed-menu-${sessionId}`);
  }

  // The search over the user's own sessions.
  searchField(): Locator {
    return this.screen().getByPlaceholder('Search by name, drink or date');
  }

  noMatches(): Locator {
    return this.screen().getByTestId('own-sessions-no-matches');
  }

  /**
   * Scroll a session's tile into the DOM and return it.
   *
   * The screen is one continuous, virtualized (`FlashList`) scroll across every
   * session the app has loaded, and it lands on the day it was opened at. Only
   * the tiles around that landing point are rendered, so one further down is
   * not in the DOM at all and waiting on the locator alone waits forever
   * (`locator.click()` has no action timeout of its own, so it burns the whole
   * test budget). A tile of that day that isn't up yet is below: the list lands
   * on the day's latest session with its earlier ones under it. So wheel down
   * over the list until it renders.
   *
   * Bounded, and it asserts on the tile at the end, so a tile that never shows
   * up fails in seconds with the locator in the message.
   */
  async revealSessionTile(sessionId: string): Promise<Locator> {
    const tile = this.sessionTile(sessionId);
    await this.screen().hover();
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (await tile.isVisible().catch(() => false)) {
        return tile;
      }
      await this.page.mouse.wheel(0, 600);
      // Let the list render the rows the scroll brought into range.
      await this.page.waitForTimeout(200);
    }
    await tile.waitFor({state: 'visible', timeout: 5_000});
    return tile;
  }

  // The empty-day message (`dayOverviewScreen.noDrinkingSessions`).
  emptyState(): Locator {
    return this.page.getByText('No drinking sessions', {exact: true});
  }

  /**
   * Turn the Home calendar to the month of a day, this one or the one before. A
   * day of the month before can be in the first row already, but there it can't
   * be tapped.
   */
  async showDay(dateString: string): Promise<void> {
    const home = this.page.getByTestId('Home Screen');
    await home
      .getByTestId(/^calendar-day-\d{4}-\d{2}-\d{2}$/)
      .first()
      .waitFor();
    const month = new Date(`${dateString}T12:00`).toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric',
    });
    const header = home.getByText(month, {exact: true});
    if (!(await header.isVisible())) {
      await home.getByRole('button', {name: 'Previous'}).first().click();
    }
    await header.waitFor();
    await this.dayCell(dateString).waitFor();
  }

  /**
   * Tap a Home calendar day cell; resolve on the Day Overview screen. With
   * `HOME_DAY_MENU` on, an empty day of the user's own opens a new session
   * instead, so a spec has to know that the day has one, or pin the flag off.
   */
  async openDay(dateString: string): Promise<void> {
    await this.dayCell(dateString).click();
    await this.screen().waitFor({state: 'visible'});
  }
}
