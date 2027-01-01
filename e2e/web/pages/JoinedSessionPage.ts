import type {Locator, Page} from '@playwright/test';

/**
 * Page Object for joined sessions (docs/joined-sessions.md): the people and the
 * rounds on the live screen, the screens to invite and to join, the joint entry
 * on Home and the page behind it.
 *
 * Somebody's row or card goes by their id, which only works for the others: in
 * their own browser a person has the account's real id.
 *
 * Actions and locators only -- assertions live in the specs.
 */
export class JoinedSessionPage {
  constructor(private readonly page: Page) {}

  id(testID: string | RegExp): Locator {
    return this.page.getByTestId(testID);
  }

  // --- The live screen -----------------------------------------------------

  /** The header's button while nobody else is there. It opens the code. */
  inviteButton(): Locator {
    return this.id('session-invite-button');
  }

  /** The header's button once somebody is. It opens the "Everyone" tab. */
  peopleButton(): Locator {
    return this.id('session-members-button');
  }

  peopleCount(): Locator {
    return this.id('session-members-count');
  }

  roundButton(): Locator {
    return this.id('session-add-round');
  }

  /** How many people a round is for */
  roundCount(): Locator {
    return this.id('session-round-count');
  }

  /** "Jana logged a beer for you" */
  pouredNote(): Locator {
    return this.id('poured-drink-note');
  }

  /** "Not mine", while the note is about one drink */
  pouredNoteAction(): Locator {
    return this.id('poured-drink-note-action');
  }

  // --- Inviting and joining ------------------------------------------------

  inviteScreen(): Locator {
    return this.id('JoinedInviteScreen');
  }

  /** The code as it's read out, in two halves */
  code(): Locator {
    return this.id('session-invite-code');
  }

  /** The line at the end of the friend list that leads to typing a code */
  codeDoor(): Locator {
    return this.id('friends-join-session');
  }

  /** From the friend list to the question whether to join. */
  async typeCode(code: string): Promise<void> {
    await this.codeDoor().click();
    await this.id('shared-session-code-input').fill(code);
    await this.id('shared-session-code-continue').click();
  }

  /** What joining means for the user's own session */
  joinExplanation(): Locator {
    return this.id('joined-join-explain');
  }

  joinButton(): Locator {
    return this.id('joined-join-confirm');
  }

  // --- Invites -------------------------------------------------------------

  inviteRow(joinedID: string): Locator {
    return this.id(`joined-invite-${joinedID}`);
  }

  answerScreen(): Locator {
    return this.id('AcceptJoinedInviteScreen');
  }

  /**
   * Open an invite from its row on Home. A row that has only just come doesn't
   * take a press (`useSteadyPress`), so press until it does.
   */
  async openInvite(joinedID: string): Promise<void> {
    const accept = this.id(`joined-invite-accept-${joinedID}`);
    await accept.waitFor();
    while (!(await this.answerScreen().isVisible())) {
      await accept.click({timeout: 2_000}).catch(() => {});
      await this.answerScreen()
        .waitFor({timeout: 2_000})
        .catch(() => {});
    }
  }

  /** One of the user's own sessions, as an answer to "Which of these was it?" */
  evening(sessionID: string): Locator {
    return this.id(`joined-evening-${sessionID}`);
  }

  newEvening(): Locator {
    return this.evening('new');
  }

  // --- The "Everyone" tab --------------------------------------------------

  /** Its name in the row of tabs, which is there only while somebody else is */
  everyoneTab(): Locator {
    return this.id('session-tab-everyone');
  }

  /** What's on it. The other tabs hide it without taking it away. */
  everyone(): Locator {
    return this.id('session-everyone-tab');
  }

  /** Everybody whose numbers it has, the user first */
  everyoneRows(): Locator {
    return this.everyone().getByTestId(/^joined-page-part-/);
  }

  everyoneRow(userID: string): Locator {
    return this.everyone().getByTestId(`joined-page-part-${userID}`);
  }

  /** Somebody whose session the user can't see */
  everyoneOther(userID: string): Locator {
    return this.everyone().getByTestId(`joined-page-other-${userID}`);
  }

  /** The number in somebody's row, or in all of them */
  unitsIn(rows: Locator): Locator {
    return rows.getByTestId('session-number-units');
  }

  /** Open somebody's session from their row. */
  async openEveryoneRow(userID: string): Promise<void> {
    await this.everyone().getByTestId(`joined-page-open-${userID}`).click();
  }

  /** Take the user's session out, from wherever that's offered. */
  async leave(): Promise<void> {
    await this.id('joined-leave').click();
    await this.page
      .getByRole('dialog')
      .getByRole('button', {name: 'Leave', exact: true})
      .click();
  }

  // --- The joint entry on Home, and its page -------------------------------

  jointCard(joinedID: string): Locator {
    return this.id(`session-feed-joint-${joinedID}`);
  }

  /** Each joint entry has one of these. */
  jointCardHeads(): Locator {
    return this.id(/^session-feed-joint-who-/);
  }

  jointRows(joinedID: string): Locator {
    return this.jointCard(joinedID).getByTestId(/^session-feed-joint-row-/);
  }

  jointRow(sessionID: string): Locator {
    return this.id(`session-feed-joint-row-${sessionID}`);
  }

  /** Somebody's face in their row, which opens their profile */
  jointRowFace(sessionID: string): Locator {
    return this.id(`session-feed-joint-profile-${sessionID}`);
  }

  /** Open everybody's entries, by the part of the card that isn't a row. */
  async openJointPage(joinedID: string): Promise<void> {
    await this.id(`session-feed-joint-who-${joinedID}`).click();
    await this.jointPage().waitFor();
  }

  jointPage(): Locator {
    return this.id('joined-page');
  }

  jointPageParts(): Locator {
    return this.jointPage().getByTestId(/^joined-page-part-/);
  }

  jointPagePart(userID: string): Locator {
    return this.jointPage().getByTestId(`joined-page-part-${userID}`);
  }

  /** The same on the page with everybody */
  jointPageFace(userID: string): Locator {
    return this.jointPage().getByTestId(`joined-page-face-${userID}`);
  }

  /** Under "Also there", whoever's session isn't shown */
  jointPageOthers(): Locator {
    return this.jointPage().getByTestId('joined-page-others');
  }

  /** The page of one session of somebody else's */
  friendSession(): Locator {
    return this.id('Friend Session Summary Screen');
  }

  /** The line on it that says whose it is, which opens their profile */
  friendSessionOwner(): Locator {
    return this.id('friend-session-owner-row');
  }

  /** On the page of the user's own session: "With Jana" */
  companions(): Locator {
    return this.id('session-companions');
  }

  backFrom(screen: Locator): Locator {
    return screen.getByRole('button', {name: 'Back', exact: true});
  }
}
