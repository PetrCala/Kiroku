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
 * reached by tapping a day cell in the Home compact calendar. Lists that day's
 * drinking sessions, each with a menu and, under a swipe to the left, Edit and
 * Delete.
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

  // A session tile, by the testID that carries its id: its accessible name says
  // what a person would, and two sessions of a day can share that.
  sessionTile(sessionId: string): Locator {
    return this.page.getByTestId(`session-row-${sessionId}`);
  }

  // "More" at the end of a tile. Its rows are `SessionPage.menuRow`.
  sessionMenuButton(sessionId: string): Locator {
    return this.page.getByTestId(`session-row-${sessionId}-menu`);
  }

  // What a swipe to the left uncovers.
  swipeAction(sessionId: string, action: 'edit' | 'delete'): Locator {
    return this.page.getByTestId(`session-row-${sessionId}-swipe-${action}`);
  }

  /** Drag a tile sideways, by as much as `distance` (negative for left). */
  async dragSessionTile(sessionId: string, distance: number): Promise<void> {
    const box = await this.sessionTile(sessionId).boundingBox();
    if (!box) {
      throw new Error(`The tile of ${sessionId} isn't on screen`);
    }
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.mouse.move(x + distance, y, {steps: 12});
    await this.page.mouse.up();
  }

  /**
   * Scroll a session's tile into the DOM and return it.
   *
   * The screen is one continuous, virtualized (`FlashList`) scroll across every
   * day the app has loaded, and it lands centered on the day it was opened at.
   * Only the rows around that landing point are rendered, so a tile further
   * down is not in the DOM at all and waiting on the locator alone waits
   * forever (`locator.click()` has no action timeout of its own, so it burns
   * the whole test budget). Days run oldest to newest, so a tile that isn't up
   * yet is below: wheel down over the list until it renders.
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

  /** Tap a Home calendar day cell; resolve on the Day Overview screen. */
  async openDay(dateString: string): Promise<void> {
    await this.dayCell(dateString).click();
    await this.screen().waitFor({state: 'visible'});
  }
}
