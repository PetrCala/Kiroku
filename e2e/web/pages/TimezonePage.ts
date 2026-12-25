import type {Locator, Page} from '@playwright/test';
import {HomePage} from './HomePage';
import {TabNav} from './TabNav';

/**
 * Page Object for the timezone screens: the account's (Settings, Profile,
 * Timezone) and a session's own.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class TimezonePage {
  constructor(private readonly page: Page) {}

  accountScreen(): Locator {
    return this.page.getByTestId('Account Screen');
  }

  /** The account's timezone screen, with the automatic switch. */
  screen(): Locator {
    return this.page.getByTestId('TimezoneInitialScreen');
  }

  automaticSwitch(): Locator {
    return this.screen().getByRole('switch', {
      name: 'Automatically determine your location',
    });
  }

  // The row that shows the account's timezone and opens the list. Its
  // accessible name is the timezone itself, so it is found by its caption.
  timezoneRow(within: Locator = this.screen()): Locator {
    return within.getByRole('menuitem').filter({hasText: 'Timezone'});
  }

  /** The list on the account's side. */
  selectScreen(): Locator {
    return this.page.getByTestId('TimezoneSelectScreen');
  }

  /** The list on a session's side. */
  sessionScreen(): Locator {
    return this.page.getByTestId(/^Ses+ionTimezoneScreen$/);
  }

  /** Search the list on `screen` for a timezone and press its row. */
  async pick(screen: Locator, timezone: string): Promise<void> {
    await screen.locator('input').first().fill(timezone);
    await screen.getByRole('button', {name: timezone, exact: true}).click();
  }

  /** From a fresh load of the app to the account's timezone screen. */
  async open(): Promise<void> {
    await new HomePage(this.page).goto();
    await new TabNav(this.page).open('Settings');
    await this.page
      .getByTestId('SettingsScreen')
      .getByRole('menuitem', {name: 'Profile', exact: true})
      .click();
    await this.timezoneRow(this.accountScreen()).click();
    await this.screen().waitFor({state: 'visible'});
  }
}
