import type {Locator, Page} from '@playwright/test';
import {HomePage} from './HomePage';
import {TabNav} from './TabNav';

/**
 * Page Object for the hour a day starts at (docs/day-boundary.md), behind
 * `DAY_BOUNDARY`: the popup over Home, the settings row and its screen, and the
 * days of the Home calendar that it moves sessions between.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class DayBoundaryPage {
  constructor(private readonly page: Page) {}

  intro(): Locator {
    return this.page.getByTestId('day-boundary-intro');
  }

  introClose(): Locator {
    return this.page.getByTestId('day-boundary-intro-close');
  }

  introConfirm(): Locator {
    return this.page.getByTestId('day-boundary-intro-confirm');
  }

  // The popup and the settings screen share the picture, the picker and the
  // effect line. Only one of the two is up at a time.
  preview(): Locator {
    return this.page.getByTestId('day-boundary-preview');
  }

  earlierButton(): Locator {
    return this.page.getByTestId('day-boundary-picker-less');
  }

  hour(): Locator {
    return this.page.getByTestId('day-boundary-picker-value');
  }

  effect(): Locator {
    return this.page.getByTestId('day-boundary-effect');
  }

  settingsSave(): Locator {
    return this.page.getByTestId('day-boundary-settings-save');
  }

  /** The row in Preferences. */
  settingsRow(): Locator {
    return this.page.getByTestId('preferences-day-start');
  }

  preferencesScreen(): Locator {
    return this.page.getByTestId('Preferences Screen');
  }

  /** From Home to Settings, Preferences. */
  async openPreferences(): Promise<void> {
    await new TabNav(this.page).open('Settings');
    await this.page
      .getByTestId('SettingsScreen')
      .getByRole('menuitem', {name: 'Preferences', exact: true})
      .click();
    await this.preferencesScreen().waitFor({state: 'visible'});
  }

  /** One day of the Home calendar, its number and its units. */
  day(dateString: string): Locator {
    return new HomePage(this.page)
      .screen()
      .getByTestId(`calendar-day-${dateString}`);
  }

  /** There only for a day that holds sessions. */
  dayWithSessions(dateString: string): Locator {
    return new HomePage(this.page)
      .screen()
      .getByTestId(`calendar-day-${dateString}-has-sessions`);
  }

  /**
   * Page the Home calendar back until it shows a day. The arrow gets the click
   * event itself, not a pointer, so this also works with the popup over Home.
   */
  async showMonth(dateString: string): Promise<void> {
    const home = new HomePage(this.page);
    await home.calendarDays().first().waitFor({state: 'attached'});
    const previous = home
      .screen()
      .getByRole('button', {name: 'Previous', includeHidden: true});
    for (let step = 0; step < 2; step += 1) {
      if ((await this.day(dateString).count()) > 0) {
        return;
      }
      await previous.dispatchEvent('click');
      await this.day(dateString)
        .waitFor({state: 'attached', timeout: 3_000})
        .catch(() => {});
    }
    await this.day(dateString).waitFor({state: 'attached'});
  }
}
