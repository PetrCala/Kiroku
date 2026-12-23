import type {Locator, Page} from '@playwright/test';

/**
 * Page Object for the notification center (docs/notifications.md): the bell in
 * Home's header and the list behind it, both behind `NOTIFICATION_BELL`.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class NotificationsPage {
  constructor(private readonly page: Page) {}

  /** The bell. Its accessible name says how many are new. */
  bell(): Locator {
    return this.page.getByTestId('notification-bell');
  }

  /** The number on the bell, absent when nothing is new. */
  bellCount(): Locator {
    return this.page.getByTestId('notification-bell-count');
  }

  screen(): Locator {
    return this.page.getByTestId('NotificationCenterScreen');
  }

  /** The names of the sections, top to bottom. */
  sectionHeadings(): Locator {
    return this.page.getByTestId('notifications-list').getByRole('heading');
  }

  /** What the list shows instead of rows. */
  emptyState(): Locator {
    return this.page.getByTestId('notifications-empty');
  }

  /** The row of one record. */
  row(notificationId: string): Locator {
    return this.page.getByTestId(`notification-${notificationId}`);
  }

  /** The row of something that waits for an answer. */
  waitingRow(key: string): Locator {
    return this.page.getByTestId(`notification-waiting-${key}`);
  }

  async open(): Promise<void> {
    await this.bell().click();
    await this.screen().waitFor({state: 'visible'});
  }

  async goBack(): Promise<void> {
    await this.screen().getByRole('button', {name: 'Back'}).click();
    await this.screen().waitFor({state: 'hidden'});
  }

  /** The main button of such a row. Its accessible name says who is asking. */
  acceptButton(key: string): Locator {
    return this.page.getByTestId(`notification-accept-${key}`);
  }

  async accept(key: string): Promise<void> {
    await this.acceptButton(key).click();
  }
}
