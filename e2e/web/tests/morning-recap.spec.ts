import type {Page} from '@playwright/test';
import {expect, KUBA, NAMES, test} from '../fixtures/joinedSessions';
import type {JoinedStage} from '../fixtures/joinedSessions';
import type {Entry, JoinedWorld} from '../fixtures/joinedWorld';
import {readOnyx, setPageVisibility} from '../fixtures/reconnect';
import {HomePage} from '../pages/HomePage';
import {MorningRecapPage} from '../pages/MorningRecapPage';
import {SessionPage} from '../pages/SessionPage';
import {TabNav} from '../pages/TabNav';

/**
 * The morning recap (docs/morning-recap.md): the day after a night that was
 * never ended, it opens by itself, asks what's missing and ends the session at
 * its last drink.
 *
 * The server is the one of the joined sessions' specs, played in the test, with
 * one person in it. So no account gets a running session, and what a save did
 * is read from the server's own copy. The night is always the same Friday, and
 * the server and the browser go by one clock, which the test moves.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const PRAGUE = 'Europe/Prague';

/** The instant of a time that night: a Friday, and the Saturday from midnight on */
function at(time: string): number {
  const day = time < '12:00' ? '2030-01-12' : '2030-01-11';
  return Date.parse(`${day}T${time}:00+01:00`);
}

const formatTime = (ts: number) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: PRAGUE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(ts);

/** What was logged that night. Between the two wines is the gap it asks about. */
const LOGGED = [
  '19:35 beer',
  '20:15 beer',
  '21:00 wine',
  '22:55 wine',
  '23:50 strong_shot',
];
const GAP = 'Anything between 21:00 and 22:55?';
const AFTER = 'And after 23:50?';

/** The same with a wine added in the gap, and with a beer after the end as well */
const WITH_WINE = [...LOGGED.slice(0, 3), '22:00 wine', ...LOGGED.slice(3)];
const COMPLETE = [...WITH_WINE, '00:35 beer'];

const RUNNING = 'still running';

/** When the other device ended the night. The recap would say 23:50. */
const ENDED_ELSEWHERE = '00:10';

/** Longer than the 30 seconds after which a return to the tab counts again */
const AWAY = 40 * SECOND;

/** From 23:55, when the world starts, to 09:12 */
const OVERNIGHT = at('09:12') - at('23:55');

/**
 * How long the recap gets to come up where it shouldn't. It waits for half a
 * second in which nothing else wants the screen.
 */
const NO_SHOW = 1_500;

const isAppOpen = (url: URL) => url.pathname.endsWith('/v1/app/open');

/** Everything a spec does in the browser */
function pagesOf(page: Page) {
  return {
    home: new HomePage(page),
    recap: new MorningRecapPage(page),
    session: new SessionPage(page),
    tabs: new TabNav(page),
  };
}

/** Put a night on the server that nobody ended. Its id. */
function leaveRunning(world: JoinedWorld, drinks = LOGGED): string {
  const entries = Object.fromEntries(
    drinks.map((drink, index): [string, Entry] => {
      const [time, key] = drink.split(' ');
      return [
        `logged-${index}`,
        {
          ts: at(time),
          key,
          count: 1,
          source: 'phone',
          author_uid: KUBA,
          target_uid: KUBA,
          created_at: at(time),
        },
      ];
    }),
  );
  const start = at(drinks[0].split(' ')[0]);
  return world.addSession(KUBA, {
    entries,
    ongoing: true,
    start_time: start,
    end_time: start,
    timezone: PRAGUE,
  }).id;
}

/** What the server has of the night. A drink that got in twice is there twice. */
function onServer(world: JoinedWorld, sessionID: string) {
  const session = world.session(KUBA, sessionID);
  return {
    drinks: world
      .drinks(KUBA, sessionID)
      .sort((a, b) => a.ts - b.ts)
      .map(({ts, key}) => `${formatTime(ts)} ${key}`),
    end: session?.ongoing ? RUNNING : formatTime(session?.end_time ?? 0),
  };
}

/**
 * The same person changes the night on their other device, which takes no
 * browser: it's the request that its app would send. `writes` are the others
 * from then on.
 */
function changeElsewhere(
  world: JoinedWorld,
  sessionID: string,
  type: string,
  payload: Record<string, unknown>,
) {
  world.handle(KUBA, {
    method: 'POST',
    path: '/v1/sessions/ops',
    body: {sessionId: sessionID, type, payload},
  });
  world.forgetCalls();
  return {writes: () => world.callsTo('POST', /^\/v1\/sessions\//)};
}

const endElsewhere = (world: JoinedWorld, sessionID: string) =>
  changeElsewhere(world, sessionID, 'end', {end_time: at(ENDED_ELSEWHERE)});

/**
 * Start the app at 09:12, with the night still running. The recap has five
 * seconds from the start then, with everything else that loads, so only what's
 * about a start does this. The others are in the app already: `returnInTheMorning`.
 */
async function openInTheMorning(joined: JoinedStage) {
  await joined.passTime(OVERNIGHT);
  const kuba = await joined.signIn(KUBA);
  return {kuba, page: kuba.page, ...pagesOf(kuba.page)};
}

/** Open the app at 23:55, with a drink of five minutes ago. */
async function openAtNight(joined: JoinedStage) {
  const kuba = await joined.signIn(KUBA);
  const pages = pagesOf(kuba.page);
  await expect(pages.home.liveSessionCard()).toBeVisible();
  return {kuba, page: kuba.page, ...pages};
}

/** What time it is in the page. Moving its clock leaves it a little behind. */
const timeIn = (page: Page) => page.evaluate(() => Date.now());

/**
 * Wait until the page's timers are on time again. Playwright's clock runs them
 * one after another, and a jump over a night makes dozens of them due at once.
 * Until those are through, a `setTimeout` of 0 takes seconds. The page's time
 * goes on meanwhile, and the recap has only five seconds of it.
 */
async function letTimersCatchUp(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<number>(resolve => {
              const setAt = performance.now();
              setTimeout(() => resolve(performance.now() - setAt), 0);
            }),
        ),
      {message: "the page's timers should be on time", timeout: 30 * SECOND},
    )
    .toBeLessThan(100);
}

/** Leave the tab and come back to it `later`. Returns when that was, for the page. */
async function comeBack(
  joined: JoinedStage,
  page: Page,
  later = AWAY,
): Promise<number> {
  await setPageVisibility(page, 'hidden');
  await joined.passTime(later);
  await letTimersCatchUp(page);
  const returnedAt = await timeIn(page);
  await setPageVisibility(page, 'visible');
  return returnedAt;
}

/** Have the app open since the night, and come back to it at 09:12. */
async function returnInTheMorning(joined: JoinedStage) {
  const opened = await openAtNight(joined);
  await comeBack(joined, opened.page, OVERNIGHT);
  return opened;
}

/** `comeBack` with no answer from the server until `answer` is called. */
async function comeBackUnanswered(
  joined: JoinedStage,
  page: Page,
  later: number,
) {
  let answer = () => {};
  const held = new Promise<void>(resolve => {
    answer = resolve;
  });
  await page.route(isAppOpen, async route => {
    await held;
    await route.fallback();
  });
  const asked = page.waitForRequest(request =>
    isAppOpen(new URL(request.url())),
  );
  const returnedAt = await comeBack(joined, page, later);
  // It has asked, so the return counted.
  await asked;
  return {answer, returnedAt};
}

/** It stays away, also once the app has the answer to what it asked `since`. */
async function expectNoRecap(page: Page, since: number): Promise<void> {
  await expect
    .poll(async () => (await readOnyx<number>(page, 'syncedAsOf')) ?? 0, {
      message: 'the app should have heard from the server',
    })
    .toBeGreaterThanOrEqual(since);
  await page.waitForTimeout(NO_SHOW);
  await expect(new MorningRecapPage(page).screen()).toHaveCount(0);
}

/** From the first screen to the summary, with a wine and a beer that were missing */
async function fillIn(recap: MorningRecapPage): Promise<void> {
  await recap.press(recap.goThrough());
  await recap.add(GAP, 'wine');
  await recap.press(recap.next());
  await recap.add(AFTER, 'beer');
  await recap.press(recap.next());
  await expect(recap.summaryTotal()).toContainText('7 drinks');
  await expect(recap.summaryEnd()).toContainText('about 00:35');
}

test.describe('morning recap', () => {
  test.use({
    timezoneId: PRAGUE,
    joinedOptions: {
      people: {[KUBA]: NAMES[KUBA]},
      flags: {MORNING_RECAP: true},
      startsAt: at('23:55'),
    },
  });

  test('fills in the night and ends it at its last drink', async ({joined}) => {
    const {world} = joined;
    const night = leaveRunning(world);
    const {page, home, recap, session} = await openInTheMorning(joined);

    await test.step('it opens by itself and asks what is missing', async () => {
      await expect(recap.opened()).toBeVisible();
      await fillIn(recap);
      // Nothing is sent while somebody taps.
      expect(onServer(world, night)).toEqual({drinks: LOGGED, end: RUNNING});
    });

    await test.step('saving ends the night, and Home says when', async () => {
      await recap.press(recap.save());
      await expect(
        recap.endedBar('Friday evening ended about 00:35'),
      ).toBeVisible();
      await expect(recap.screen()).toHaveCount(0);
      await expect
        .poll(() => onServer(world, night))
        .toEqual({drinks: COMPLETE, end: '00:35'});
    });

    await test.step('Edit opens the ended session', async () => {
      await recap.editEnded().click();
      await page.waitForURL(new RegExp(`/${night}/summary`));
      await expect(session.detailStat('drinks')).toContainText('7');
    });

    await test.step('and no recap comes back', async () => {
      await session.detailBackButton().click();
      await expect(home.screen()).toBeVisible();
      await expectNoRecap(page, await comeBack(joined, page));
    });
  });

  test.describe('without its animations', () => {
    // The night doesn't play then, which saves each of these a few seconds.
    test.use({contextOptions: {reducedMotion: 'reduce'}});

    test('leaves the end set on another device alone', async ({joined}) => {
      const {world} = joined;
      const night = leaveRunning(world);
      const {page, recap} = await returnInTheMorning(joined);
      await recap.press(recap.nothingMissing());
      await expect(recap.save()).toBeVisible();

      const {writes} = endElsewhere(world, night);
      await joined.deliver(KUBA);
      await expect(recap.ended()).toBeVisible();
      await expect(recap.save()).toHaveCount(0);

      await recap.openSession().click();
      await page.waitForURL(new RegExp(`/${night}/summary`));
      expect(writes()).toEqual([]);
      expect(onServer(world, night)).toEqual({
        drinks: LOGGED,
        end: ENDED_ELSEWHERE,
      });
    });

    test('asks about such an end before it saves, when the push got lost', async ({
      joined,
    }) => {
      const {world} = joined;
      const night = leaveRunning(world);
      const {page, recap} = await returnInTheMorning(joined);
      await recap.press(recap.nothingMissing());
      await expect(recap.save()).toBeVisible();

      // Nothing is delivered. What the app gets is what it asks for on the
      // return, and the user is faster than the answer.
      const {writes} = endElsewhere(world, night);
      const {answer} = await comeBackUnanswered(joined, page, AWAY);
      await recap.press(recap.save());
      await expect(recap.saving()).toBeVisible();
      expect(writes()).toEqual([]);

      answer();
      await expect(recap.ended()).toBeVisible();
      expect(writes()).toEqual([]);
      expect(onServer(world, night)).toEqual({
        drinks: LOGGED,
        end: ENDED_ELSEWHERE,
      });
    });

    test('ends nothing without a connection, and is finished later', async ({
      joined,
    }) => {
      const {world} = joined;
      const night = leaveRunning(world);
      const {kuba, page, home, recap} = await returnInTheMorning(joined);
      await fillIn(recap);

      await test.step('it says so, and the night goes on', async () => {
        await kuba.setOffline(true);
        await comeBack(joined, page);
        await recap.press(recap.save());
        await expect(recap.refused()).toContainText(
          "Couldn't check the session",
        );
        await recap.press(recap.finishLater());
        await expect(recap.screen()).toHaveCount(0);
        await expect(home.screen()).toBeVisible();
        expect(onServer(world, night)).toEqual({drinks: LOGGED, end: RUNNING});
      });

      await test.step('the drinks follow with the connection', async () => {
        await kuba.setOffline(false);
        await expect
          .poll(() => onServer(world, night), {timeout: 30 * SECOND})
          .toEqual({drinks: COMPLETE, end: RUNNING});
        // It has had its chance, and waits for the next return.
        await expect(recap.screen()).toHaveCount(0);
      });

      await test.step('one tap ends it on the next return', async () => {
        await comeBack(joined, page);
        await recap.press(recap.save());
        await expect
          .poll(() => onServer(world, night))
          .toEqual({drinks: COMPLETE, end: '00:35'});
      });
    });

    test('keeps the drinks and the session with the cross', async ({
      joined,
    }) => {
      const {world} = joined;
      const night = leaveRunning(world);
      const {page, home, recap} = await returnInTheMorning(joined);
      await recap.press(recap.goThrough());
      await recap.add(GAP, 'wine');
      await recap.close().click();

      await expect(recap.screen()).toHaveCount(0);
      await expect(home.liveSessionCard()).toBeVisible();
      await expect
        .poll(() => onServer(world, night))
        .toEqual({drinks: WITH_WINE, end: RUNNING});

      await expectNoRecap(page, await comeBack(joined, page));
      expect(onServer(world, night)).toEqual({
        drinks: WITH_WINE,
        end: RUNNING,
      });
    });

    test('gets out of the way when they drink on in the same session', async ({
      joined,
    }) => {
      const {world} = joined;
      const night = leaveRunning(world);
      const {page, home, recap} = await returnInTheMorning(joined);
      await recap.press(recap.goThrough());
      await recap.add(GAP, 'wine');

      // It's still on the screen in the evening, with the next beer logged on
      // the watch.
      const evening = at('09:12') + 10 * HOUR;
      await joined.passTime(10 * HOUR);
      const {writes} = changeElsewhere(world, night, 'add_entry', {
        entryId: 'next-beer',
        ts: evening,
        key: 'beer',
        count: 1,
        source: 'watch',
      });
      await expect(recap.screen()).toBeVisible();
      await joined.deliver(KUBA);

      await expect(recap.screen()).toHaveCount(0);
      await expect(home.liveSessionCard()).toBeVisible();
      const drinks = [...WITH_WINE, '19:12 beer'];
      await expect
        .poll(() => onServer(world, night))
        .toEqual({drinks, end: RUNNING});

      // Nor on a return, while they're out.
      await expectNoRecap(page, await comeBack(joined, page));
      expect(onServer(world, night)).toEqual({drinks, end: RUNNING});
      expect(writes()).toHaveLength(1);
    });

    test.describe('stays away', () => {
      test('when the server takes more than five seconds, until the next return', async ({
        joined,
      }) => {
        leaveRunning(joined.world);
        const {page, recap} = await openAtNight(joined);
        const {answer, returnedAt} = await comeBackUnanswered(
          joined,
          page,
          OVERNIGHT,
        );
        await joined.passTime(6 * SECOND);
        answer();
        await expectNoRecap(page, returnedAt);

        await comeBack(joined, page);
        await expect(recap.opened()).toBeVisible();
      });

      test('when the user has tapped something, until the next return', async ({
        joined,
      }) => {
        leaveRunning(joined.world);
        const {page, recap, tabs} = await openAtNight(joined);
        const {answer, returnedAt} = await comeBackUnanswered(
          joined,
          page,
          OVERNIGHT,
        );
        // The tab they're on, so Home stays in front and only the tap is new.
        await tabs.open('Home');
        answer();
        await expectNoRecap(page, returnedAt);

        await comeBack(joined, page);
        await expect(recap.opened()).toBeVisible();
      });

      test('when the night was ended', async ({joined}) => {
        const {world} = joined;
        const night = leaveRunning(world);
        const {page, home, recap} = await openAtNight(joined);
        const {writes} = endElsewhere(world, night);
        const {answer, returnedAt} = await comeBackUnanswered(
          joined,
          page,
          OVERNIGHT,
        );
        // All this device knows is that it's running. It has to ask first.
        await page.waitForTimeout(NO_SHOW);
        await expect(recap.screen()).toHaveCount(0);

        answer();
        await expectNoRecap(page, returnedAt);
        await expect(home.liveSessionCard()).toHaveCount(0);
        expect(writes()).toEqual([]);
      });

      test('while the last drink is an hour old', async ({joined}) => {
        leaveRunning(joined.world, [...LOGGED, '08:12 beer']);
        const openedAt = at('09:12');
        const {page, home, recap} = await openInTheMorning(joined);
        await expect(home.liveSessionCard()).toBeVisible();
        await expectNoRecap(page, openedAt);

        // Four hours after it, the night is over.
        await comeBack(joined, page, 3 * HOUR + 10 * MINUTE);
        await expect(recap.opened()).toBeVisible();
      });
    });
  });
});
