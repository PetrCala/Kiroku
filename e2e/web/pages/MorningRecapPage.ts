import type {Locator, Page} from '@playwright/test';

/**
 * How long a button of the recap ignores taps after its screen came up, and a
 * little more (`SETTLE_MS` in `useRecapWalk`). By then the screen before it has
 * faded out as well.
 */
const SETTLE = 750;

/**
 * Page Object for the morning recap (docs/morning-recap.md): the screen itself,
 * and the bar it leaves on Home.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class MorningRecapPage {
  constructor(private readonly page: Page) {}

  private id(testID: string): Locator {
    return this.page.getByTestId(testID);
  }

  screen(): Locator {
    return this.id('morning-recap');
  }

  /** The recap once its opening is over. Until then a tap only ends that. */
  opened(): Locator {
    return this.page.locator(
      '[data-testid="morning-recap"]:not([aria-hidden="true"])',
    );
  }

  /**
   * Press a button that has just come up, with the opening too. One tap that
   * waits, and not several that don't: a second one would count for the screen
   * after it.
   */
  async press(button: Locator): Promise<void> {
    await this.opened().waitFor({state: 'visible'});
    await button.waitFor({state: 'visible'});
    await this.page.waitForTimeout(SETTLE);
    await button.click();
  }

  goThrough(): Locator {
    return this.id('recap-go-through');
  }

  /** From the first screen straight to the last */
  nothingMissing(): Locator {
    return this.id('recap-nothing-missing');
  }

  /** The cross */
  close(): Locator {
    return this.id('recap-close');
  }

  // --- A question ----------------------------------------------------------

  /** By its text, because two of them are there while one fades into the other. */
  question(title: string): Locator {
    return this.id('recap-question-title').filter({hasText: title});
  }

  chip(drinkKey: string): Locator {
    return this.id(`recap-chip-${drinkKey}`);
  }

  /** The drinks of a type added at this question. A tap takes one back. */
  token(drinkKey: string): Locator {
    return this.id(`recap-token-${drinkKey}`);
  }

  next(): Locator {
    return this.id('recap-next');
  }

  /** Answer a question with one drink, once the night has got to it. */
  async add(title: string, drinkKey: string): Promise<void> {
    await this.question(title).waitFor({state: 'visible'});
    await this.page.waitForTimeout(SETTLE);
    await this.chip(drinkKey).click();
    await this.token(drinkKey).waitFor({state: 'visible'});
  }

  // --- The summary ---------------------------------------------------------

  summaryTotal(): Locator {
    return this.id('recap-summary-total');
  }

  summaryEnd(): Locator {
    return this.id('recap-summary-ends');
  }

  save(): Locator {
    return this.id('recap-save');
  }

  /**
   * What the button shows for as long as it's working. It's disabled then, but
   * on the web a disabled Pressable carries no `aria-disabled`.
   */
  saving(): Locator {
    return this.save().getByRole('progressbar');
  }

  // --- When it can't be saved ----------------------------------------------

  /** "This session has already ended", in place of the night */
  ended(): Locator {
    return this.id('recap-ended');
  }

  openSession(): Locator {
    return this.id('recap-open-session');
  }

  refused(): Locator {
    return this.id('recap-refused');
  }

  /** The other way on when the session couldn't be checked. The recap comes back. */
  finishLater(): Locator {
    return this.id('recap-finish-later');
  }

  // --- The bar on Home -----------------------------------------------------

  /** By what it says, which is in two pieces on the screen: the night, its end. */
  endedBar(sentence: string): Locator {
    return this.id('recap-ended-bar').getByLabel(sentence, {exact: true});
  }

  editEnded(): Locator {
    return this.id('recap-ended-edit');
  }
}
