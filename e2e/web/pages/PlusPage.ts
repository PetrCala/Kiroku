import type {Locator, Page} from '@playwright/test';
import texts from '../fixtures/texts';

/**
 * Page Object for Kiroku Plus (docs/premium.md): the plan's page, its row in
 * Settings, the palettes, and our own ads with their ways out.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class PlusPage {
  constructor(private readonly page: Page) {}

  id(testID: string | RegExp): Locator {
    return this.page.getByTestId(testID);
  }

  /** The row in Settings that opens the plan */
  settingsRow(): Locator {
    return this.id('plus-banner');
  }

  /** The plan's page: the offer, or the member's own with Plus */
  screen(): Locator {
    return this.id('PlusScreen');
  }

  /** The headline for somebody without Plus */
  offer(): Locator {
    return this.screen().getByText(texts.plus.page.title, {exact: true});
  }

  /** The headline for somebody with it */
  membership(): Locator {
    return this.screen().getByText(texts.plus.member.title, {exact: true});
  }

  link(name: string): Locator {
    return this.screen().getByRole('link', {name, exact: true});
  }

  closeButton(): Locator {
    return this.screen().getByRole('button', {
      name: texts.common.close,
      exact: true,
    });
  }

  buyButton(): Locator {
    return this.id('plus-buy');
  }

  /** The coin next to a name */
  coins(): Locator {
    return this.page.getByLabel(texts.plus.coinAccessibilityLabel);
  }

  palette(id: string): Locator {
    return this.id(`plus-palette-${id}`);
  }

  /** Every color the preview of a palette is drawn in */
  async previewColors(): Promise<string[]> {
    return this.id('palette-preview').evaluate(preview => {
      const colors = Array.from(preview.querySelectorAll('*')).flatMap(
        element => {
          const {backgroundColor, fill} = getComputedStyle(element);
          return [backgroundColor, fill];
        },
      );
      return Array.from(new Set(colors));
    });
  }

  homeCard(): Locator {
    return this.id('plus-home-card');
  }

  feedCard(): Locator {
    return this.id('plus-feed-card');
  }

  /** The ad that covers Home */
  fullScreen(): Locator {
    return this.id('plus-full-screen-page');
  }

  crewLimitSheet(): Locator {
    return this.id('plus-limit-sheet-OWN_CREWS');
  }
}
