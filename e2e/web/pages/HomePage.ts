import type {Locator, Page} from '@playwright/test';
import {reachAuthenticatedApp} from '../fixtures/devGates';

/**
 * Page Object for the Home tab root (`HomeScreen`, the calendar view), which is
 * where the app lands after a successful sign-in.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class HomePage {
  constructor(private readonly page: Page) {}

  /**
   * Open the app root and land on Home. An already-authenticated context boots
   * here, but on a dev/staging build the email-verification gate is re-shown on
   * every fresh load for an unverified account, so clear any such gate before
   * returning.
   */
  async goto(): Promise<void> {
    await this.page.goto('/');
    await reachAuthenticatedApp(this.page);
  }

  // `testID` becomes `data-testid` under react-native-web.
  screen(): Locator {
    return this.page.getByTestId('Home Screen');
  }

  // The header's avatar + display-name button, which opens the signed-in
  // user's own Profile. It carries no label (its name is the account's display
  // name), so it is found by testID. It only renders once the user's profile
  // has loaded; until then the first button on Home is the floating
  // start-session one, so never pick it by position.
  profileEntry(): Locator {
    return this.screen().getByTestId('home-profile-button');
  }

  // The "Last session" banner (`HomeBanner`, neutral tone), shown once the user
  // has a completed session and no live one. Its accessible name is the
  // `homeScreen.banners.lastSession.a11y` string.
  lastSessionBanner(): Locator {
    return this.page.getByRole('button', {name: /^View your last session/});
  }

  /** The user's own cards in the feed, in no order: see `topmost`. */
  ownFeedCards(): Locator {
    const owner = this.page.getByTestId('session-feed-owner');
    return this.feedCards().filter({has: owner.filter({hasText: /^You$/})});
  }

  /**
   * The highest one on the page. The feed's list moves its rows around with
   * transforms, so the first in the document needn't be the first on screen.
   */
  private async topmost(cards: Locator): Promise<Locator> {
    const tops = await cards.evaluateAll(elements =>
      elements.map(element => element.getBoundingClientRect().top),
    );
    return cards.nth(tops.indexOf(Math.min(...tops)));
  }

  /**
   * Open the user's most recent session's detail page from Home: from the
   * banner, or from its card while `SESSION_FEED` is on, which the dev backend
   * can override.
   */
  async openLastSession(): Promise<void> {
    const banner = this.lastSessionBanner();
    const cards = this.ownFeedCards();
    await banner.or(cards.first()).first().waitFor({state: 'visible'});
    const lastSession = (await banner.isVisible())
      ? banner
      : await this.topmost(cards);
    await lastSession.click();
    await this.page.waitForURL(/drinking-session\/[^/]+\/summary/);
  }

  /** Open the signed-in user's own Profile from the Home header. */
  async openOwnProfile(): Promise<void> {
    await this.profileEntry().click();
    await this.page.waitForURL(/\/profile\//);
  }

  // --- Session feed (Sessions v2 W5, behind `SESSION_FEED`) ----------------

  /** Home's list while the feed is on: the calendar, and the cards below it. */
  feed(): Locator {
    return this.page.getByTestId('session-feed');
  }

  /** Every card in the feed. */
  feedCards(): Locator {
    return this.page.getByTestId(/^session-feed-card-/);
  }

  /** The card of one session. */
  feedCard(sessionId: string): Locator {
    return this.page.getByTestId(`session-feed-card-${sessionId}`);
  }

  /** The owner's face on a session's card, which opens their profile. */
  feedCardFace(sessionId: string): Locator {
    return this.feedCard(sessionId).getByTestId('session-feed-face-button');
  }

  /** The owner's name there, which opens it too. */
  feedCardName(sessionId: string): Locator {
    return this.feedCard(sessionId).getByTestId('session-feed-name-button');
  }

  /** The "..." on a session's card. */
  feedCardMenu(sessionId: string): Locator {
    return this.page.getByTestId(`session-feed-menu-${sessionId}`);
  }

  /** The live badge on a session's card. */
  feedLiveBadge(sessionId: string): Locator {
    return this.feedCard(sessionId).getByTestId('session-feed-live');
  }

  /** The card at the top of Home while the user is in a session. */
  liveSessionCard(): Locator {
    return this.page.getByRole('button', {name: /^Open your live session/});
  }

  /** The days of the calendar's month. */
  calendarDays(): Locator {
    return this.screen().getByTestId(/^calendar-day-\d{4}-\d{2}-\d{2}$/);
  }

  /** Clear any dev gates and wait until the Home screen is mounted. */
  async waitUntilVisible(): Promise<void> {
    await reachAuthenticatedApp(this.page);
  }
}
