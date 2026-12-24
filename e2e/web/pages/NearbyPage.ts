import type {Locator, Page} from '@playwright/test';
import {reachAuthenticatedApp} from '../fixtures/devGates';

/**
 * Page Object for nearby friends (docs/nearby-join.md): its settings screen, the
 * card and the line on Home, the banner over other screens, and the screen of
 * one friend.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class NearbyPage {
  constructor(private readonly page: Page) {}

  /** Open Privacy, and the settings from their row there. */
  async openSettings(): Promise<void> {
    await this.page.goto('/settings/privacy');
    await reachAuthenticatedApp(this.page);
    await this.page.getByRole('menuitem', {name: /^Nearby friends/}).click();
    await this.settings().waitFor({state: 'visible'});
  }

  settings(): Locator {
    return this.page.getByTestId('NearbyFriendsScreen');
  }

  mainSwitch(): Locator {
    return this.settings().getByRole('switch', {
      name: 'Nearby friends',
      exact: true,
    });
  }

  /** The line beside the switch: what leaves the phone, and for how long. */
  whatIsSent(): Locator {
    return this.page.getByTestId('nearby-settings-what-is-sent');
  }

  /** There once the server has said it's on. Until then the friends are locked. */
  turnOnForAll(): Locator {
    return this.page.getByTestId('nearby-settings-all');
  }

  /** By the whole name: the test account has friends of its own in the list. */
  friendSwitch(name: string): Locator {
    return this.settings().getByRole('switch', {
      name: `Match with ${name}`,
      exact: true,
    });
  }

  /** Asks the browser again. There only while it won't say. */
  allowLocation(): Locator {
    return this.page.getByTestId('nearby-settings-allow-location');
  }

  banner(): Locator {
    return this.page.getByTestId('nearby-banner');
  }

  card(): Locator {
    return this.page.getByTestId('nearby-card');
  }

  async openMatch(friendId: string): Promise<void> {
    await this.page.getByTestId(`nearby-match-accept-${friendId}`).click();
    await this.match().waitFor({state: 'visible'});
  }

  /** The line on Home that says it's on. */
  homeLine(): Locator {
    return this.page.getByTestId('nearby-home-line');
  }

  async turnOffFromHome(): Promise<void> {
    await this.page.getByTestId('nearby-home-line-turn-off').click();
  }

  /** The screen of one friend who might be nearby. */
  match(): Locator {
    return this.page.getByTestId('NearbyMatchScreen');
  }

  answer(): Locator {
    return this.page.getByTestId('nearby-match-answer');
  }

  done(): Locator {
    return this.page.getByTestId('nearby-match-done');
  }
}
