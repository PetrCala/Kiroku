import type {Locator, Page} from '@playwright/test';

/**
 * Page Object for what a new account goes through: the onboarding modal, the
 * usual drinks (a step of it and a settings screen), and the first drinks that
 * Home offers before the first session.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class FirstRunPage {
  constructor(private readonly page: Page) {}

  // --- Onboarding (`OnboardingScreenLayout`), a screen per step ------------

  termsScreen(): Locator {
    return this.page.getByTestId('TermsScreen');
  }

  usernameScreen(): Locator {
    return this.page.getByTestId('DisplayNameScreen');
  }

  usualDrinksScreen(): Locator {
    return this.page.getByTestId('OnboardingUsualDrinksScreen');
  }

  // The button on the first step that names, and switches to, the other
  // language.
  languageSwitch(): Locator {
    return this.page.getByTestId('onboarding-language-switch');
  }

  async acceptTerms(): Promise<void> {
    await this.termsScreen().getByRole('checkbox').click();
    await this.termsScreen().getByRole('button', {name: 'Confirm'}).click();
  }

  // The username is filled in already, from the account.
  async continueFromUsername(): Promise<void> {
    await this.usernameScreen().getByRole('button', {name: 'Continue'}).click();
  }

  // The last step's one button: "Skip", or "Continue" once a drink is picked.
  finishButton(): Locator {
    return this.page.getByTestId('usual-drinks-finish');
  }

  async goBackFromUsername(): Promise<void> {
    await this.usernameScreen().getByRole('button', {name: 'Back'}).click();
  }

  async goBackFromUsualDrinks(): Promise<void> {
    await this.usualDrinksScreen().getByRole('button', {name: 'Back'}).click();
  }

  // --- Usual drinks (`UsualDrinksPicker`) ----------------------------------

  // The checkbox that is a drink's row. It lies under the row's serving, so
  // `toggleDrink` taps it beside the name instead of in its middle.
  drinkRow(drinkKey: string): Locator {
    return this.page.getByTestId(`usual-drink-${drinkKey}`);
  }

  /** Every drink the picker lists, from top to bottom. */
  async drinkRowKeys(): Promise<string[]> {
    return this.page
      .getByRole('checkbox')
      .and(this.page.getByTestId(/^usual-drink-/))
      .evaluateAll(rows =>
        rows.map(row =>
          (row.getAttribute('data-testid') ?? '').replace('usual-drink-', ''),
        ),
      );
  }

  async toggleDrink(drinkKey: string): Promise<void> {
    await this.drinkRow(drinkKey).click({position: {x: 200, y: 12}});
  }

  // A picked drink's serving, which opens its steppers.
  drinkServing(drinkKey: string): Locator {
    return this.page.getByTestId(`usual-drink-serving-${drinkKey}`);
  }

  // Several rows can be open at once, so a stepper is looked up in its row.
  servingStep(
    drinkKey: string,
    dimension: 'size' | 'strength',
    direction: 'less' | 'more',
  ): Locator {
    return this.page
      .getByTestId(`usual-drink-card-${drinkKey}`)
      .getByTestId(`usual-drink-${dimension}-${direction}`);
  }

  // The settings screen's button.
  saveButton(): Locator {
    return this.page.getByTestId('usual-drinks-save');
  }

  // --- First drinks on Home (`FirstDrinkList`) -----------------------------

  firstDrinks(): Locator {
    return this.page.getByTestId('first-drinks');
  }

  firstDrink(drinkKey: string): Locator {
    return this.page.getByTestId(`first-drink-${drinkKey}`);
  }

  // The two other ways to begin, under the drinks.
  somethingElseButton(): Locator {
    return this.page.getByTestId('first-drink-something-else');
  }

  pastNightButton(): Locator {
    return this.page.getByTestId('first-drink-past-night');
  }

  /** The drinks Home offers, in their order. */
  async firstDrinkKeys(): Promise<string[]> {
    return this.page
      .getByTestId(/^first-drink-(?!something-else|past-night)/)
      .evaluateAll(rows =>
        rows.map(row =>
          (row.getAttribute('data-testid') ?? '').replace('first-drink-', ''),
        ),
      );
  }
}
