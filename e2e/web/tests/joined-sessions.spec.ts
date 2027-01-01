import type {Page} from '@playwright/test';
import {
  ADAM,
  expect,
  JANA,
  KUBA,
  NAMES,
  TERKA,
  test,
} from '../fixtures/joinedSessions';
import type {JoinedStage} from '../fixtures/joinedSessions';
import type {Entry, Session} from '../fixtures/joinedWorld';
import {HomePage} from '../pages/HomePage';
import {JoinedSessionPage} from '../pages/JoinedSessionPage';
import {SessionPage} from '../pages/SessionPage';
import {TabNav} from '../pages/TabNav';

/**
 * Joined sessions (docs/joined-sessions.md): everybody keeps a session of their
 * own, and friends see them together. The people here share a server that's
 * played in the test (`fixtures/joinedSessions.ts`), so nothing is written
 * anywhere and the specs don't need a kiroku-api that has the routes.
 *
 * What happens to one person reaches another only by `joined.deliver`, so no
 * spec depends on how fast anything is. Every drink is a beer, which the wheel
 * starts on and which is one unit.
 */

const HOUR = 60 * 60 * 1000;

const PEOPLE_OF_THREE = {
  [KUBA]: NAMES[KUBA],
  [JANA]: NAMES[JANA],
  [TERKA]: NAMES[TERKA],
};

/** Everything a spec does in one person's browser */
function pagesOf(page: Page) {
  return {
    home: new HomePage(page),
    session: new SessionPage(page),
    joined: new JoinedSessionPage(page),
    tabs: new TabNav(page),
  };
}

/** A session that somebody has logged some beers in */
function addNight(
  {world}: JoinedStage,
  person: string,
  beers: number,
  fields: Partial<Session> & {start_time: number},
): Session {
  const at = fields.start_time;
  const entries = Object.fromEntries(
    Array.from({length: beers}, (_, index): [string, Entry] => [
      `${person}-beer-${index}`,
      {
        ts: at + index,
        key: 'beer',
        count: 1,
        volume_ml: 500,
        abv: 0.05,
        author_uid: person,
        target_uid: person,
        created_at: at + index,
      },
    ]),
  );
  return world.addSession(person, {entries, ...fields});
}

function addLiveNight(
  stage: JoinedStage,
  person: string,
  beers: number,
): Session {
  const start = Date.now() - HOUR;
  return addNight(stage, person, beers, {
    ongoing: true,
    start_time: start,
    end_time: start,
  });
}

test.describe('joined sessions', () => {
  test('go from a code to one entry in the feed', async ({joined}) => {
    const {world} = joined;
    const [{page: kubasPage}, {page: janasPage}] = await Promise.all([
      joined.signIn(KUBA),
      joined.signIn(JANA),
    ]);
    const kuba = pagesOf(kubasPage);
    const jana = pagesOf(janasPage);

    const code = await test.step('one makes a code', async () => {
      await kuba.session.startLiveSession();
      await kuba.session.addDrinkButton().click();
      await expect(kuba.session.totalUnits()).toHaveText('1');
      await expect(kuba.session.detailsTab()).toBeVisible();
      await expect(kuba.joined.everyoneTab()).toHaveCount(0);
      await kuba.joined.inviteButton().click();
      await expect(kuba.joined.code()).toHaveText(/^\w{3} \w{3}$/);
      return kuba.joined.code().innerText();
    });

    await test.step('the other joins with it', async () => {
      await jana.tabs.open('Friends');
      await jana.joined.typeCode(code);
      await expect(jana.joined.joinExplanation()).toContainText(NAMES[KUBA]);
      await jana.joined.joinButton().click();
      // The screen is there twice for a moment as it comes up.
      await janasPage.waitForURL(/\/live$/);
      await expect(jana.session.liveScreen()).toHaveCount(1);
      await expect(jana.joined.roundCount()).toHaveText('2');
      await jana.session.addDrinkButton().click();
      await expect(jana.session.totalUnits()).toHaveText('1');
    });

    const kubasID = world.liveSession(KUBA)?.id ?? '';
    const janasID = world.liveSession(JANA)?.id ?? '';
    const joinedID = world.session(JANA, janasID)?.joined_id ?? '';
    expect(jana.session.currentSessionId()).toBe(janasID);
    expect(janasID).not.toBe(kubasID);

    await test.step('both see each other on a tab of their own', async () => {
      await joined.deliver(KUBA);
      await kuba.joined.backFrom(kuba.joined.inviteScreen()).click();
      for (const [{joined: people, session}, other] of [
        [kuba, JANA],
        [jana, KUBA],
      ] as const) {
        await expect(people.peopleCount()).toHaveText('2');
        await people.peopleButton().click();
        await expect(people.everyone()).toBeVisible();
        await expect(people.everyoneRows()).toHaveCount(2);
        await expect(people.everyoneRow(other)).toContainText(NAMES[other]);
        await expect(people.everyoneRow(other)).toContainText('Live');
        await expect(people.unitsIn(people.everyoneRows())).toHaveText([
          '1',
          '1',
        ]);
        await session.addTab().click();
        await expect(people.everyone()).toBeHidden();
      }
    });

    await test.step("a round reaches the other, who says it isn't theirs", async () => {
      await jana.joined.roundButton().click();
      await expect(jana.session.totalUnits()).toHaveText('2');
      await expect.poll(() => world.drinks(KUBA, kubasID).length).toBe(2);
      await joined.deliver(KUBA);
      await expect(kuba.joined.pouredNote()).toContainText(
        `${NAMES[JANA]} logged a beer for you`,
      );
      await expect(kuba.session.totalUnits()).toHaveText('2');

      await kuba.joined.pouredNoteAction().click();
      await expect(kuba.session.totalUnits()).toHaveText('1');
      await expect(kuba.joined.pouredNote()).toBeHidden();
    });

    await test.step('a round logged back and undone leaves both', async () => {
      await kuba.joined.roundButton().click();
      await expect(kuba.session.totalUnits()).toHaveText('2');
      await kuba.session.undoRemoveButton().click();
      await expect(kuba.session.totalUnits()).toHaveText('1');
      // The undo is the last to reach the server.
      await expect
        .poll(() =>
          Object.values(world.session(JANA, janasID)?.entries ?? {})
            .filter(drink => drink.poured_by === KUBA)
            .map(drink => drink.deleted),
        )
        .toEqual([true]);
      expect(world.drinks(KUBA, kubasID).map(drink => drink.poured_by)).toEqual(
        [undefined],
      );

      // It came to the other, and went again.
      await joined.deliverNext(JANA);
      await expect(jana.session.totalUnits()).toHaveText('3');
      await joined.deliver(JANA);
      await expect(jana.session.totalUnits()).toHaveText('2');
      // "Not mine" was about the other session only.
      expect(world.drinks(JANA, janasID)).toHaveLength(2);
    });

    await test.step('each ends their own', async () => {
      await kuba.session.save();
      await joined.deliver(JANA);
      await expect(jana.joined.roundButton()).toBeHidden();
      // Whoever has ended theirs is still one of them.
      await jana.joined.peopleButton().click();
      await expect(jana.joined.everyoneRow(KUBA)).toContainText('Ended at');
      await expect(
        jana.joined.unitsIn(jana.joined.everyoneRow(KUBA)),
      ).toHaveText('1');
      expect(world.session(JANA, janasID)?.ongoing).toBe(true);
      await jana.session.save();
      await joined.deliver(KUBA);
    });

    await test.step('Home shows both of them one entry', async () => {
      // Coming back to Home reads the feed once a minute at most, opening the
      // app always does.
      await Promise.all([kuba.home.goto(), jana.home.goto()]);
      for (const {home, joined: feed} of [kuba, jana]) {
        await expect(feed.jointRows(joinedID)).toHaveCount(2);
        await expect(feed.jointCard(joinedID)).toContainText('You and');
        await expect(home.feedCards()).toHaveCount(0);
      }
    });

    await test.step('which opens everybody, or one of them', async () => {
      await kuba.joined.openJointPage(joinedID);
      await expect(kuba.joined.jointPageParts()).toHaveCount(2);
      await expect(kuba.joined.jointPagePart(JANA)).toContainText(NAMES[JANA]);
      await expect(kuba.joined.jointPagePart(JANA)).toContainText(/2\s*units/);

      await jana.joined.jointRow(kubasID).click();
      await janasPage.waitForURL(new RegExp(`/${kubasID}/summary`));
      await expect(jana.joined.friendSession()).toContainText(NAMES[KUBA]);
      await expect(jana.joined.friendSession()).toContainText(/1\s*unit/);
    });
  });

  test("lead to a person's profile from their face", async ({joined}) => {
    const {world} = joined;
    const evening = Date.now() - 20 * HOUR;
    const together = {start_time: evening, end_time: evening + 3 * HOUR};
    const kubas = addNight(joined, KUBA, 2, together);
    const janas = addNight(joined, JANA, 1, together);
    const {id: joinedID} = world.addLink([
      [KUBA, kubas.id],
      [JANA, janas.id],
    ]);
    const before = evening - 48 * HOUR;
    const alone = addNight(joined, KUBA, 3, {
      name: 'Football',
      start_time: before,
      end_time: before + 2 * HOUR,
    });
    const {page} = await joined.signIn(JANA);
    const jana = pagesOf(page);
    const atProfile = new RegExp(`/profile/${KUBA}$`);
    const atSession = new RegExp(`/${alone.id}/summary`);

    await test.step('on a card: the face and the name', async () => {
      for (const part of [
        jana.home.feedCardFace(alone.id),
        jana.home.feedCardName(alone.id),
      ]) {
        await part.click();
        await page.waitForURL(atProfile);
        await page.goBack();
        await expect(jana.home.feedCard(alone.id)).toBeVisible();
      }
    });

    await test.step('the rest of it opens the session, whose top does too', async () => {
      await jana.home
        .feedCard(alone.id)
        .getByText(/^Football · /)
        .click();
      await page.waitForURL(atSession);
      await jana.joined.friendSessionOwner().click();
      await page.waitForURL(atProfile);
      await page.goBack();
      await page.waitForURL(atSession);
      await page.goBack();
      await expect(jana.home.feedCard(alone.id)).toBeVisible();
    });

    await test.step('on a joint card and its page: the face in a row', async () => {
      await jana.joined.jointRowFace(kubas.id).click();
      await page.waitForURL(atProfile);
      await page.goBack();
      await jana.joined.openJointPage(joinedID);
      await jana.joined.jointPageFace(KUBA).click();
      await page.waitForURL(atProfile);
    });
  });

  test.describe('with a friend looking on', () => {
    test.use({joinedOptions: {people: PEOPLE_OF_THREE}});

    test('come apart when somebody leaves', async ({joined}) => {
      const {world} = joined;
      const kubas = addLiveNight(joined, KUBA, 2);
      const janas = addLiveNight(joined, JANA, 1);
      const {id: joinedID} = world.addLink([
        [KUBA, kubas.id],
        [JANA, janas.id],
      ]);
      const [{page: kubasPage}, {page: terkasPage}] = await Promise.all([
        joined.signIn(KUBA),
        joined.signIn(TERKA),
      ]);
      const kuba = pagesOf(kubasPage);
      const terka = pagesOf(terkasPage);
      await expect(terka.joined.jointRows(joinedID)).toHaveCount(2);

      await kuba.home.liveSessionCard().click();
      await expect(kuba.joined.roundCount()).toHaveText('2');
      await expect(kuba.session.totalUnits()).toHaveText('2');
      await kuba.joined.peopleButton().click();
      await kuba.joined.leave();

      // The tab goes with the others, and the user lands on the first one.
      await expect(kuba.joined.everyoneTab()).toHaveCount(0);
      await expect(kuba.joined.everyone()).toHaveCount(0);
      await expect(kuba.session.addDrinkButton()).toBeVisible();
      await expect(kuba.joined.inviteButton()).toBeVisible();
      await expect(kuba.joined.roundButton()).toBeHidden();
      await expect(kuba.session.totalUnits()).toHaveText('2');
      expect(world.drinks(KUBA, kubas.id)).toHaveLength(2);
      expect(world.membersOf(joinedID)).toEqual([JANA]);

      // Coming back to Home reads the feed once a minute at most, opening the
      // app always does.
      await terka.home.goto();
      await expect(terka.home.feedCard(kubas.id)).toBeVisible();
      await expect(terka.home.feedCard(janas.id)).toBeVisible();
      await expect(terka.joined.jointCardHeads()).toHaveCount(0);
    });
  });

  test.describe('with a friend who hides theirs, and a stranger', () => {
    test.use({
      joinedOptions: {
        people: NAMES,
        friends: [
          [KUBA, JANA],
          [KUBA, TERKA],
          [JANA, ADAM],
        ],
      },
    });

    test("show each other's numbers as they change", async ({joined}) => {
      const {world} = joined;
      const kubas = addLiveNight(joined, KUBA, 2);
      const janas = addLiveNight(joined, JANA, 1);
      const terkas = addLiveNight(joined, TERKA, 3);
      terkas.visibility = 'private';
      const adams = addLiveNight(joined, ADAM, 4);
      world.addLink([
        [KUBA, kubas.id],
        [JANA, janas.id],
        [TERKA, terkas.id],
        [ADAM, adams.id],
      ]);
      const {page} = await joined.signIn(KUBA);
      const kuba = pagesOf(page);
      const reads = () =>
        world.callsTo('GET', /^\/v1\/joined-sessions\/[^/]+\/entries/);

      await test.step('not before the tab is opened', async () => {
        await kuba.home.liveSessionCard().click();
        await expect(kuba.session.addDrinkButton()).toBeVisible();
        await expect(kuba.joined.peopleCount()).toHaveText('4');
        await expect(kuba.joined.everyone()).toBeHidden();
        expect(reads()).toEqual([]);
      });

      await test.step('a name is all there is of the other two', async () => {
        await kuba.joined.everyoneTab().click();
        await expect(
          kuba.joined.unitsIn(kuba.joined.everyoneRows()),
        ).toHaveText(['2', '1']);
        for (const other of [TERKA, ADAM]) {
          const row = kuba.joined.everyoneOther(other);
          await expect(row).toContainText(NAMES[other]);
          await expect(row).toContainText('Live');
          await expect(kuba.joined.unitsIn(row)).toHaveCount(0);
        }
        // Only somebody who isn't a friend can be asked to be one.
        await expect(
          kuba.joined.everyoneOther(ADAM).getByRole('button'),
        ).toHaveCount(1);
        // A friend's name leads to their profile instead.
        await expect(
          kuba.joined.everyoneOther(TERKA).getByRole('button'),
        ).toHaveAccessibleName(
          `${NAMES[TERKA]}, Live, Open ${NAMES[TERKA]}'s profile`,
        );
      });

      await test.step('a drink gets here by itself', async () => {
        const readsBefore = reads().length;
        world.handle(JANA, {
          method: 'POST',
          path: '/v1/sessions/ops',
          body: {
            sessionId: janas.id,
            type: 'add_entry',
            payload: {
              entryId: 'janas-next-beer',
              ts: Date.now(),
              key: 'beer',
              count: 1,
              source: 'phone',
            },
          },
        });
        await joined.deliver(KUBA);
        await expect(
          kuba.joined.unitsIn(kuba.joined.everyoneRow(JANA)),
        ).toHaveText('2');
        expect(reads()).toHaveLength(readsBefore);
      });

      await test.step('and a row leads to their session', async () => {
        await kuba.joined.openEveryoneRow(JANA);
        await expect(kuba.joined.friendSession()).toContainText(NAMES[JANA]);
        await kuba.joined.backFrom(kuba.joined.friendSession()).click();
        await expect(kuba.joined.everyone()).toBeVisible();
      });
    });
  });

  test("don't show a part its owner keeps private", async ({joined}) => {
    const {world} = joined;
    const start = Date.now() - 5 * HOUR;
    const kubas = addNight(joined, KUBA, 2, {start_time: start});
    const janas = addNight(joined, JANA, 3, {
      start_time: start,
      visibility: 'private',
    });
    const janasOther = addNight(joined, JANA, 1, {
      start_time: start - 48 * HOUR,
      end_time: start - 46 * HOUR,
    });
    world.addLink([
      [KUBA, kubas.id],
      [JANA, janas.id],
    ]);
    const {page} = await joined.signIn(KUBA);
    const kuba = pagesOf(page);

    // Jana's other evening says that the feed is in.
    await expect(kuba.home.feedCard(janasOther.id)).toBeVisible();
    await expect(kuba.home.feedCard(kubas.id)).toBeVisible();
    await expect(kuba.home.feedCards()).toHaveCount(2);
    await expect(kuba.joined.jointCardHeads()).toHaveCount(0);

    // Who was there is no secret among those who were.
    await kuba.home.feedCard(kubas.id).click();
    await kuba.joined.companions().click();
    await expect(kuba.joined.jointPageOthers()).toContainText(NAMES[JANA]);
    await expect(kuba.joined.jointPageParts()).toHaveCount(1);
  });

  test('can be put together after the evening', async ({joined}) => {
    const {world} = joined;
    const start = Date.now() - 5 * HOUR;
    const kubas = addNight(joined, KUBA, 2, {start_time: start});
    const janas = addNight(joined, JANA, 1, {start_time: start + HOUR / 2});
    const janasOther = addNight(joined, JANA, 1, {
      start_time: start - 12 * HOUR,
      end_time: start - 10 * HOUR,
    });
    world.handle(KUBA, {
      method: 'POST',
      path: '/v1/joined-sessions/invite',
      body: {sessionId: kubas.id, userIds: [JANA]},
    });
    const joinedID = world.session(KUBA, kubas.id)?.joined_id ?? '';
    const {page} = await joined.signIn(JANA);
    const jana = pagesOf(page);

    await expect(jana.joined.inviteRow(joinedID)).toContainText(NAMES[KUBA]);
    await jana.joined.openInvite(joinedID);
    await expect(jana.joined.evening(janas.id)).toBeChecked();
    await expect(jana.joined.evening(janasOther.id)).not.toBeChecked();
    await expect(jana.joined.newEvening()).not.toBeChecked();
    await jana.joined.joinButton().click();

    await expect(jana.joined.jointPageParts()).toHaveCount(2);
    await expect(jana.joined.jointPagePart(KUBA)).toContainText(NAMES[KUBA]);
    expect(world.membersOf(joinedID)).toEqual([KUBA, JANA]);
    expect(world.session(JANA, janas.id)?.joined_id).toBe(joinedID);
    expect(world.session(JANA, janasOther.id)?.joined_id).toBeUndefined();
    expect(world.sessionsOf(JANA)).toHaveLength(2);
  });

  test.describe('with the flag off', () => {
    test.use({
      joinedOptions: {
        people: PEOPLE_OF_THREE,
        flags: {JOINED_SESSIONS: false},
      },
    });

    test('are nowhere, and never asked for', async ({joined}) => {
      const {world} = joined;
      const start = Date.now() - 5 * HOUR;
      const kubas = addLiveNight(joined, KUBA, 1);
      const janas = addLiveNight(joined, JANA, 1);
      const terkas = addNight(joined, TERKA, 1, {start_time: start});
      world.addLink([
        [KUBA, kubas.id],
        [JANA, janas.id],
      ]);
      world.handle(TERKA, {
        method: 'POST',
        path: '/v1/joined-sessions/invite',
        body: {sessionId: terkas.id, userIds: [KUBA]},
      });
      world.forgetCalls();
      const {page} = await joined.signIn(KUBA);
      const kuba = pagesOf(page);

      await expect(kuba.home.feedCard(janas.id)).toBeVisible();
      await expect(kuba.home.feedCard(terkas.id)).toBeVisible();
      await expect(kuba.joined.jointCardHeads()).toHaveCount(0);
      await expect(kuba.joined.id(/^joined-/)).toHaveCount(0);

      await kuba.home.liveSessionCard().click();
      await kuba.session.addDrinkButton().click();
      await expect(kuba.session.totalUnits()).toHaveText('2');
      await expect(kuba.joined.roundButton()).toHaveCount(0);
      await expect(kuba.joined.peopleButton()).toHaveCount(0);
      await expect(kuba.joined.inviteButton()).toHaveCount(0);
      await kuba.session.save();

      const feeds = world.callsTo('GET', /^\/v1\/feed(\?|$)/);
      expect(feeds.length).toBeGreaterThan(0);
      // The people's ids have "joined" in them too.
      const asked = world.calls.filter(({path, body}) =>
        /joined-(sessions|invite)|joined=|joined_|add_round|round_targets/.test(
          `${path} ${JSON.stringify(body)}`,
        ),
      );
      expect(asked).toEqual([]);
    });
  });
});
