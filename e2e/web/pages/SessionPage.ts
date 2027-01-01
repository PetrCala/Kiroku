import type {Locator, Page} from '@playwright/test';
import {isOpOfType} from '../fixtures/e2eHooks';

/**
 * Page Object for the drinking-session lifecycle: the Home start-session FAB,
 * the live/edit session window (`DrinkingSessionWindow`), and the post-save
 * session summary.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class SessionPage {
  constructor(private readonly page: Page) {}

  // The floating action button on Home that opens the start-session popover
  // (`StartSessionButtonAndPopover`). Its accessibility label is the
  // `startSession.newSessionExplained` string, or `openRunningSession` with
  // `HOME_DAY_MENU` on while a session is running.
  fab(): Locator {
    return this.page.getByRole('button', {
      name: /^(Start a session \(Floating action\)|Open the running session)$/,
    });
  }

  // Popover items render as `MenuItem`s whose accessible name is their title.
  // Which ones there are depends on `HOME_DAY_MENU`, which the dev backend can
  // override. This one starts a live session immediately.
  liveSessionMenuItem(): Locator {
    return this.page.getByRole('menuitem', {name: /^(Live|Today)$/});
  }

  // A past session, on its date screen first.
  pastSessionMenuItem(): Locator {
    return this.page.getByRole('menuitem', {name: /^(Edit|Another day)$/});
  }

  // Yesterday's drinks with nothing asked in between, with `HOME_DAY_MENU` on.
  yesterdayMenuItem(): Locator {
    return this.page.getByRole('menuitem', {name: 'Yesterday', exact: true});
  }

  // The live drinking-session screen (`LiveSessionScreen.displayName`).
  liveScreen(): Locator {
    return this.page.getByTestId('Live Session Screen');
  }

  // The one way on from the location sheet a live session opens with for
  // somebody who hasn't been asked yet (`LocationTaggingPrompt`).
  locationSheetButton(): Locator {
    return this.page.getByRole('button', {name: 'Continue', exact: true});
  }

  // The edit drinking-session screen (`EditSessionScreen.displayName`), reached
  // from a saved session's summary via the header edit button.
  editScreen(): Locator {
    return this.page.getByTestId('Edit Session Screen');
  }

  // The post-save read-only summary (`SessionSummaryScreen.displayName`).
  summaryScreen(): Locator {
    return this.page.getByTestId('Session Summary Screen');
  }

  // The headline unit count on the session window (testID added in
  // `DrinkingSessionWindow`). Reads "0" until a drink is logged.
  totalUnits(): Locator {
    return this.page.getByTestId('session-total-units');
  }

  // --- Session detail page (the evolved summary, RFC §9) -------------------

  // The session's name in the detail page header.
  detailName(): Locator {
    return this.page.getByTestId('session-detail-name');
  }

  // One of the three stats in the detail page's hero strip. With
  // `SESSION_REPLAY` on the page has the number block in its place.
  detailStat(stat: 'duration' | 'units' | 'drinks'): Locator {
    return this.page.getByTestId(`session-stat-${stat}`);
  }

  // The units at the top of the detail page, whichever top it has: the stat
  // strip, or the number block `SESSION_REPLAY` puts there. The block counts up
  // to its number the first time a session is opened.
  detailUnits(): Locator {
    return this.summaryScreen().getByTestId(/^session-(stat|number)-units$/);
  }

  // The name, the day and what a screen reader says for the number block, on
  // the detail page with `SESSION_REPLAY` on.
  detailReplaySummary(): Locator {
    return this.summaryScreen().getByTestId('own-session-summary');
  }

  // The photo on top of the detail page, with `SESSION_REPLAY` on.
  detailTopPhoto(): Locator {
    return this.summaryScreen().getByTestId('own-session-photo-0');
  }

  // A tile of the photo gallery. The photo on top of the page has the same
  // name, and a test ID, which the tiles don't.
  galleryPhoto(name: string): Locator {
    return this.summaryScreen()
      .getByRole('button', {name})
      .and(this.page.locator(':not([data-testid])'));
  }

  // A row of the drink breakdown, one per drink type the session contains.
  detailDrinkRow(drinkKey: string): Locator {
    return this.page.getByTestId(`session-drink-${drinkKey}`);
  }

  // Any row of the breakdown, for counting how many types are shown.
  detailDrinkRows(): Locator {
    return this.page.getByTestId(/^session-drink-/);
  }

  // The photo gallery's add tile (`SessionPhotoGallery`).
  addPhotoButton(): Locator {
    return this.page.getByTestId('session-add-photo');
  }

  // A button that adds one drink on one tap, on whichever screen the session
  // gets: the "+" of the legacy screen's per-type steppers
  // (`add-drink-<key>`), or the capture screen's one Add button
  // (`session-add-drink`). Either adds units, so the smoke flow takes the
  // first.
  firstAddDrinkButton(): Locator {
    return this.page.getByTestId(/^(add-drink-.+|session-add-drink)$/).first();
  }

  // --- Add panel (`AddDrinkPanel`): a wheel, two steppers behind a bar, one
  // button ----------------------------------------------------------------

  // The panel itself: what the drinks listed above it must not move.
  addDrinkPanel(): Locator {
    return this.page.getByTestId('session-add-drink-panel');
  }

  // The wheel of drink types. The row in its middle is the drink that Add
  // logs; rows far from the middle are outside its frame.
  drinkWheel(): Locator {
    return this.page.getByTestId('drink-wheel');
  }

  wheelRow(drinkKey: string): Locator {
    return this.page.getByTestId(`drink-wheel-row-${drinkKey}`);
  }

  // How many drinks of a type the session holds, as its wheel row shows it.
  wheelTally(drinkKey: string): Locator {
    return this.page.getByTestId(`drink-wheel-tally-${drinkKey}`);
  }

  /** The drink types in the wheel's order. */
  async wheelDrinkKeys(): Promise<string[]> {
    return this.page
      .getByTestId(/^drink-wheel-row-/)
      .evaluateAll(rows =>
        rows.map(row =>
          (row.getAttribute('data-testid') ?? '').replace(
            'drink-wheel-row-',
            '',
          ),
        ),
      );
  }

  /**
   * How far each row's icon and name, taken as a pair, sit from the wheel's
   * centre line: sideways, in pixels. Rows outside the wheel's frame are left
   * out.
   */
  async wheelLabelOffsets(): Promise<Record<string, number>> {
    return this.drinkWheel().evaluate(wheel => {
      const frame = wheel.getBoundingClientRect();
      const centre = frame.left + frame.width / 2;
      const offsets: Record<string, number> = {};
      wheel
        .querySelectorAll('[data-testid^="drink-wheel-label-"]')
        .forEach(label => {
          const icon = label.firstElementChild?.getBoundingClientRect();
          const name = label.lastElementChild?.getBoundingClientRect();
          if (
            !icon ||
            !name ||
            icon.bottom < frame.top ||
            icon.top > frame.bottom
          ) {
            return;
          }
          const drinkKey = (label.getAttribute('data-testid') ?? '').replace(
            'drink-wheel-label-',
            '',
          );
          offsets[drinkKey] = (icon.left + name.right) / 2 - centre;
        });
      return offsets;
    });
  }

  /** The drink type in the middle of the wheel. */
  async selectedDrinkKey(): Promise<string> {
    const testId = await this.page
      .locator('[data-testid^="drink-wheel-row-"][aria-checked="true"]')
      .getAttribute('data-testid');
    return (testId ?? '').replace('drink-wheel-row-', '');
  }

  /**
   * Turn the wheel to a drink type by tapping the row next to the middle one
   * until it gets there, the short way round. Only the middle's neighbours
   * are sure to be inside the wheel's frame.
   */
  async pickDrink(drinkKey: string): Promise<void> {
    const drinkKeys = await this.wheelDrinkKeys();
    const target = drinkKeys.indexOf(drinkKey);
    if (target < 0) {
      throw new Error(`The wheel has no ${drinkKey}`);
    }
    for (let turns = 0; turns < drinkKeys.length; turns++) {
      const current = drinkKeys.indexOf(await this.selectedDrinkKey());
      if (current === target) {
        return;
      }
      const forward = (target - current + drinkKeys.length) % drinkKeys.length;
      const step = forward <= drinkKeys.length / 2 ? 1 : -1;
      const next =
        drinkKeys[(current + step + drinkKeys.length) % drinkKeys.length];
      await this.wheelRow(next).click();
      await this.page
        .locator(`[data-testid="drink-wheel-row-${next}"][aria-checked="true"]`)
        .waitFor();
      // The row settles in the middle before the next tap aims at one.
      await this.page.waitForTimeout(300);
    }
    throw new Error(`The wheel did not reach ${drinkKey}`);
  }

  /**
   * Drag the wheel by this many rows and let go, the way a thumb turns it.
   * A positive number brings later drink types to the middle. `onStep` runs
   * at each point along the drag, with the wheel held mid-turn.
   */
  async turnWheel(rows: number, onStep?: () => Promise<void>): Promise<void> {
    const box = await this.drinkWheel().boundingBox();
    if (!box) {
      throw new Error('The wheel is not on screen');
    }
    const x = box.x + box.width / 2;
    const startY = box.y + box.height / 2;
    const distance = -rows * 58;
    const steps = 16;
    await this.page.mouse.move(x, startY);
    await this.page.mouse.down();
    for (let step = 1; step <= steps; step++) {
      await this.page.mouse.move(x, startY + (distance * step) / steps);
      await this.page.waitForTimeout(16);
      await onStep?.();
    }
    // Held still before letting go, so it is a drag and not a flick.
    await this.page.waitForTimeout(150);
    await this.page.mouse.up();
    await this.page.waitForTimeout(350);
  }

  // The bar right above Add, with the serving on it. The steppers are behind it.
  servingDetailsBar(): Locator {
    return this.page.getByTestId('serving-details-bar');
  }

  /** Get the steppers out. The app keeps the bar the way it was last left. */
  async openServingDetails(): Promise<void> {
    const bar = this.servingDetailsBar();
    if ((await bar.getAttribute('aria-expanded')) !== 'true') {
      await bar.click();
    }
    await this.servingValue('size').waitFor();
  }

  // The steppers behind the bar: the serving's size and its strength.
  servingStep(
    dimension: 'size' | 'strength',
    direction: 'less' | 'more',
  ): Locator {
    return this.page.getByTestId(`serving-${dimension}-${direction}`);
  }

  servingValue(dimension: 'size' | 'strength'): Locator {
    return this.page.getByTestId(`serving-${dimension}-value`);
  }

  // The one button that logs a drink: the one in the middle of the wheel, at
  // the serving the bar or the open steppers show.
  addDrinkButton(): Locator {
    return this.page.getByTestId('session-add-drink');
  }

  // --- Drink list (`SessionDrinkList`) and the sheet a drink opens ---------

  // The one row in sight: the session's last drink.
  lastDrinkRow(): Locator {
    return this.page.getByTestId(/^timeline-entry-/);
  }

  // The way from the strip into the whole session ("All 5"). It only shows
  // once the session has more than the one drink in sight.
  drinksDoor(): Locator {
    return this.page.getByTestId('session-drinks-door');
  }

  // The sheet behind the door (`SessionDrinksSheet`): every drink of the
  // session, oldest first. A tap on a row closes it and opens that drink; a
  // swipe removes it, with the undo offered inside the sheet.
  drinksSheet(): Locator {
    return this.page.getByTestId('session-drinks-sheet');
  }

  drinksSheetRows(): Locator {
    return this.page.getByTestId(/^session-drinks-entry-/);
  }

  drinksSheetCloseButton(): Locator {
    return this.drinksSheet().getByRole('button', {name: 'Close'});
  }

  // The sheet a tapped drink opens (`DrinkSheet`). Its choices are
  // `drink-sheet-serving-<i>`, `drink-sheet-when-<i>` and
  // `drink-sheet-count-<n>`; each applies as it is tapped.
  drinkSheet(): Locator {
    return this.page.getByTestId('drink-sheet');
  }

  drinkSheetChoice(kind: 'serving' | 'when' | 'count', value: number): Locator {
    return this.page.getByTestId(`drink-sheet-${kind}-${value}`);
  }

  drinkSheetRemoveButton(): Locator {
    return this.page.getByTestId('drink-sheet-remove');
  }

  drinkSheetDoneButton(): Locator {
    return this.page.getByTestId('drink-sheet-done');
  }

  // The undo offer that follows a removal (`SessionUndoToast`).
  removedDrinkToast(): Locator {
    return this.page.getByTestId('session-undo-toast');
  }

  undoRemoveButton(): Locator {
    return this.page.getByTestId('session-undo');
  }

  /**
   * Drag a drink row left by `distance` px and let go, the way a thumb swipes
   * it. Past the row's threshold this removes the drink.
   */
  async swipeRowLeft(row: Locator, distance = 220): Promise<void> {
    // A row in a sheet that is still sliding in is not where it will be. A trial
    // click waits for it to stop, near the left edge, clear of the undo offer.
    await row.click({trial: true, position: {x: 20, y: 10}});
    const box = await row.boundingBox();
    if (!box) {
      throw new Error('The row to swipe is not on screen');
    }
    const y = box.y + box.height / 2;
    const startX = box.x + box.width - 40;
    const steps = 12;
    await this.page.mouse.move(startX, y);
    await this.page.mouse.down();
    for (let step = 1; step <= steps; step++) {
      await this.page.mouse.move(startX - (distance * step) / steps, y);
    }
    await this.page.mouse.up();
  }

  // Same button for both wordings: "End session" (live) / "Save Session" (a
  // saved session being edited). On the capture screen it sits in the header
  // and reads "End session" / "Save"; its accessible name is unchanged. The
  // dialog that confirms ending has a button of the same name, opened after
  // this one, so the first match is always the screen's own.
  saveButton(): Locator {
    return this.page
      .getByRole('button', {
        name: /^(End session|Save Session)$/,
      })
      .first();
  }

  // The capture screen asks before it ends a live session. These are the
  // dialog's two answers. The confirming one shares its name with the header
  // button, so it is looked up inside the dialog.
  endConfirmButton(): Locator {
    return this.page
      .getByRole('dialog')
      .getByRole('button', {name: 'End session', exact: true});
  }

  keepGoingButton(): Locator {
    return this.page.getByRole('button', {name: 'Keep going', exact: true});
  }

  // Same button for both wordings: "Discard Session" (live) / "Delete Session"
  // (a saved session being edited). Only the legacy screen has it in its
  // bottom bar; the capture screen keeps it on the Details tab.
  discardButton(): Locator {
    return this.page.getByRole('button', {
      name: /^(Discard|Delete) Session$/,
    });
  }

  // The capture screen's two tabs (`SessionTabs`). A legacy session's screen
  // has none.
  addTab(): Locator {
    return this.page.getByTestId('session-tab-add');
  }

  detailsTab(): Locator {
    return this.page.getByTestId('session-tab-details');
  }

  // What the first tab holds: the totals, the last drink and the add panel.
  addPanel(): Locator {
    return this.page.getByTestId('session-add-tab');
  }

  // What the second tab holds: the session's details (`SessionDetailsTab`).
  detailsPanel(): Locator {
    return this.page.getByTestId('session-details-tab');
  }

  /**
   * Drag sideways from `start` by `distance` px, negative to the left, and keep
   * holding. The tabs follow; `page.mouse.up()` lets go.
   */
  async dragTabs(start: Locator, distance: number): Promise<void> {
    const box = await start.boundingBox();
    if (!box) {
      throw new Error('The place to drag from is not on screen');
    }
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const steps = 12;
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    for (let step = 1; step <= steps; step++) {
      await this.page.mouse.move(x + (distance * step) / steps, y);
    }
  }

  // A row of the Details tab, by its label ("Note", "Private", ...).
  detailsRow(name: string | RegExp): Locator {
    return this.detailsPanel().getByRole('menuitem', {name});
  }

  // The tab's destructive row, same two wordings as `discardButton`.
  discardDetailsRow(): Locator {
    return this.detailsRow(/^(Discard|Delete) Session$/);
  }

  // The name in the capture screen's header. A press turns it into a field.
  nameButton(): Locator {
    return this.page.getByTestId('session-name-button');
  }

  nameHeading(): Locator {
    return this.page.getByTestId('session-name-heading');
  }

  nameInput(): Locator {
    return this.page.getByTestId('session-name-input');
  }

  // The drinks-by-type counts in the capture screen's summary row.
  tally(drinkKey: string): Locator {
    return this.page.getByTestId(`session-tally-${drinkKey}`);
  }

  // What confirms discarding a running session. Told from `discardButton` by
  // its lower-case "session".
  confirmDiscardButton(): Locator {
    return this.page.getByRole('button', {name: /^(Discard|Delete) session$/});
  }

  // The menu of a finished session: "more" in the summary header, and its rows,
  // which are the same wherever the menu is opened from (`SessionMenu`).
  summaryMenuButton(): Locator {
    return this.page.getByTestId('summary-session-menu');
  }

  menuRow(name: string): Locator {
    return this.page.getByRole('menuitem', {name, exact: true});
  }

  // The offer to take a delete back (`DeletedSessionBar`).
  deletedBar(): Locator {
    return this.page.getByTestId('deleted-session-bar').last();
  }

  undoDeleteButton(): Locator {
    return this.page.getByTestId('deleted-session-undo').last();
  }

  // The edit affordance in the summary header (testID
  // `summary-edit-session`). Loads the session into the edit buffer and opens
  // the edit screen.
  summaryEditButton(): Locator {
    return this.page.getByTestId('summary-edit-session');
  }

  /**
   * Open the FAB popover and start a live session; resolve on the live screen.
   * One that is already running opens instead, with `HOME_DAY_MENU` on without
   * the popover.
   */
  async startLiveSession(): Promise<void> {
    await this.fab().click();
    const menuItem = this.liveSessionMenuItem();
    await menuItem.or(this.liveScreen()).first().waitFor({state: 'visible'});
    if (await menuItem.isVisible()) {
      await menuItem.click();
    }
    await this.liveScreen().waitFor({state: 'visible'});
  }

  /**
   * The session id is carried in the session-screen URL
   * (`/drinking-session/<id>/live` and, after save, `/.../summary`). The saved
   * session keeps the same id, so specs use it to assert on the exact session.
   */
  currentSessionId(): string {
    const match = /drinking-session\/([^/]+)\//.exec(this.page.url());
    if (!match) {
      throw new Error(
        `Could not parse a session id from URL: ${this.page.url()}`,
      );
    }
    return match[1];
  }

  /** Tap the first drink's "+" once. */
  async logOneDrink(): Promise<void> {
    await this.firstAddDrinkButton().click();
  }

  /**
   * Resolve on the next successful response from a session endpoint. Session
   * writes go through the app's persisted request queue, which lives in the
   * browser context's IndexedDB; Playwright closes that context as soon as a
   * test ends, so a write still sitting in the queue is lost with it. Awaiting
   * the response makes sure the write reached the dev backend.
   */
  waitForSessionDelete(): Promise<unknown> {
    return this.page.waitForResponse(
      response =>
        response.url().includes('/v1/sessions/delete') && response.ok(),
    );
  }

  /**
   * Resolve once a save reached the server. Which request carries it depends on
   * the flags the dev backend serves: a whole-session
   * `POST /v1/sessions/update`, or, for a schema 2 session with `SESSION_OPS`
   * on, one or more `POST /v1/sessions/ops`. This accepts either, so specs
   * don't have to know which path the app took.
   *
   * On the op path, which op marks the save depends on the screen:
   *
   * - A live session closes with an `end` op. Its drinks already went out as
   *   their own ops while it ran, so matching the endpoint alone could resolve
   *   on one of those, before the save reached the server.
   * - An edit session never sends `end` (it has already ended) and keeps its
   *   changes local until the save, so the first op after the click belongs to
   *   this save. A save that changed nothing sends no op at all.
   */
  private waitForSessionSave(isEdit: boolean): Promise<unknown> {
    return this.page.waitForResponse(response => {
      if (!response.ok()) {
        return false;
      }
      const url = response.url();
      if (url.includes('/v1/sessions/update')) {
        return true;
      }
      return (
        url.includes('/v1/sessions/ops') &&
        (isEdit || isOpOfType(response.request().postData(), 'end'))
      );
    });
  }

  /**
   * Save the session; resolve on the summary screen once the save reached the
   * server.
   */
  async save(): Promise<void> {
    const isEdit = await this.editScreen().isVisible();
    // The capture screen asks before it ends a live session. Which screen a
    // session gets depends on a flag the dev backend can override, so look.
    const asksFirst = !isEdit && (await this.detailsTab().count()) > 0;
    const saved = this.waitForSessionSave(isEdit);
    await this.saveButton().click();
    if (asksFirst) {
      await this.endConfirmButton().click();
    }
    await this.summaryScreen().waitFor({state: 'visible'});
    await saved;
  }

  /**
   * Save a session that was made on the edit screen; resolve once the save
   * reached the server. It has no summary under it, so the app goes back to
   * where it was made.
   */
  async saveNewPastSession(): Promise<void> {
    const saved = this.waitForSessionSave(true);
    await this.saveButton().click();
    await saved;
    await this.editScreen().waitFor({state: 'hidden'});
  }

  // The detail page's header back arrow (`HeaderWithBackButton`, labelled
  // `common.back`). Distinct from browser back: this is the in-app handler.
  detailBackButton(): Locator {
    return this.summaryScreen().getByRole('button', {
      name: 'Back',
      exact: true,
    });
  }

  // The button at the bottom of the detail page, which leaves it as well.
  detailConfirmButton(): Locator {
    return this.summaryScreen().getByRole('button', {
      name: 'Confirm',
      exact: true,
    });
  }

  /** From the summary, open the edit screen for the saved session. */
  async openEditFromSummary(): Promise<void> {
    await this.summaryEditButton().click();
    await this.editScreen().waitFor({state: 'visible'});
  }

  /**
   * Discard the open running session, or delete the open saved one. Only a
   * running one asks first. A saved one goes at once, can be brought back for a
   * few seconds, and the request leaves when those are up.
   */
  async pressDiscard(): Promise<void> {
    const isLive = await this.liveScreen().isVisible();
    // Which screen a session gets depends on its schema and on a flag the dev
    // backend can override, so take whichever way to discard is on screen.
    if ((await this.detailsTab().count()) > 0) {
      await this.detailsTab().click();
      await this.discardDetailsRow().click();
    } else {
      await this.discardButton().click();
    }
    if (isLive) {
      await this.confirmDiscardButton().click();
    }
  }

  /**
   * `pressDiscard`, and resolve once the delete reached the server, so a test
   * ending right after it does not leave the session behind on the shared dev
   * account.
   */
  async discardAndConfirm(): Promise<void> {
    const deleted = this.waitForSessionDelete();
    await this.pressDiscard();
    await deleted;
  }
}
