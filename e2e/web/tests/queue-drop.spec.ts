import type {Page, Route} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {openHomeOnLegacySessionWrites} from '../fixtures/featureFlags';
import {ONYX_KEYS, readOnyx} from '../fixtures/reconnect';
import {SessionPage} from '../pages/SessionPage';

/**
 * Failure semantics of the persisted request queue, driven end to end on the
 * web build against a real kiroku-api, with `page.route` standing in for the
 * failure modes the queue must tell apart:
 *
 *  - a deterministic 4xx is sent ONCE, rolled back, and the write queued behind
 *    it goes out at once instead of waiting through the retry backoff;
 *  - a transient failure (408, 425, 429, 5xx, no response at all) keeps the
 *    write queued and it delivers once the server recovers, even after the
 *    whole retry budget is burned;
 *  - a write burning its whole retry budget stays queued and the next
 *    reconnection delivers it.
 *
 * The queue is exercised through whole-session writes, so every test pins its
 * page to the legacy write path. `session-ops.spec.ts` covers the op path.
 *
 * Every test starts a real live session on the test account and deletes
 * it again (awaiting the delete response) in a `finally`, whatever screen it
 * ends on.
 *
 * The tests that wait on the app's own timers (the retry backoff, the live
 * flush cooldown, the reachability probe) run the page on Playwright's clock
 * and move it forward rather than wait those timers out in real time.
 */

const UPDATE_PATH = '**/v1/sessions/update';
const DELETE_PATH = '/v1/sessions/delete';
const HEALTHZ_PATH = '**/v1/healthz';

// How long the whole retry backoff takes with the production tuning (10
// retries, waits doubling from ~100 ms to the 10 s cap): about 35 s. A write
// behind a rejected one used to wait this long.
const FULL_BACKOFF_MS = 35_000;

type SessionUpdateBody = {
  sessionId?: string;
  sessionIsLive?: boolean;
  session?: {drinks?: Record<string, unknown>; ongoing?: boolean};
};

type SeenUpdate = {
  at: number;
  sessionId: string;
  sessionIsLive: boolean;
  /** A live flush carries `ongoing: true`; the finalize carries `false`. */
  ongoing: boolean;
  drinks: number;
  /** HTTP status handed to the page; -1 means the request was aborted. */
  status: number;
  injected: boolean;
};

type Injection = {status: number} | {abort: true} | undefined;

/**
 * Intercept `POST /v1/sessions/update`. `decide` picks, per request, whether
 * to hand the page an injected status, abort it, or let it through to the
 * real API. Every request is recorded, including the ones that never reached
 * the server.
 */
async function interceptSessionUpdates(
  page: Page,
  decide: (body: SessionUpdateBody, seen: SeenUpdate[]) => Injection,
  seen: SeenUpdate[] = [],
): Promise<SeenUpdate[]> {
  await page.route(UPDATE_PATH, async (route: Route) => {
    const body = (route.request().postDataJSON() ?? {}) as SessionUpdateBody;
    const record: SeenUpdate = {
      at: Date.now(),
      sessionId: body.sessionId ?? '',
      sessionIsLive: !!body.sessionIsLive,
      ongoing: !!body.session?.ongoing,
      drinks: Object.keys(body.session?.drinks ?? {}).length,
      status: 0,
      injected: false,
    };
    seen.push(record);
    const injection = decide(body, seen);
    if (injection && 'abort' in injection) {
      record.status = -1;
      record.injected = true;
      await route.abort('failed');
      return;
    }
    if (injection) {
      record.status = injection.status;
      record.injected = true;
      await route.fulfill({
        status: injection.status,
        headers: {
          'content-type': 'application/json',
          'access-control-allow-origin': '*',
        },
        body: JSON.stringify({error: `injected ${injection.status} (e2e)`}),
      });
      return;
    }
    const response = await route.fetch();
    record.status = response.status();
    await route.fulfill({response});
  });
  return seen;
}

/**
 * Delete the session the test created, from whichever screen it ended on, and
 * wait for the delete to reach the server (the queue lives in the context's
 * IndexedDB, which dies with the context). Any injection is removed first so
 * the delete cannot be held up by an earlier failure.
 */
async function deleteSessionBestEffort(
  page: Page,
  session: SessionPage,
): Promise<void> {
  await page.unrouteAll({behavior: 'ignoreErrors'});
  const deleted = page
    .waitForResponse(response => response.url().includes(DELETE_PATH), {
      timeout: FULL_BACKOFF_MS + 10_000,
    })
    .catch(() => undefined);
  if (
    await session
      .summaryScreen()
      .isVisible()
      .catch(() => false)
  ) {
    await session.openEditFromSummary().catch(() => undefined);
  }
  if (
    !(await session
      .discardButton()
      .isVisible()
      .catch(() => false))
  ) {
    return;
  }
  await session.pressDiscard();
  await deleted;
}

/** Start a live session on Home and hand back its id. */
async function startSession(page: Page, session: SessionPage): Promise<string> {
  await openHomeOnLegacySessionWrites(page);
  await session.startLiveSession();
  return session.currentSessionId();
}

// One step of `advanceClock`: how far the page's clock jumps, and how much real
// time the page then gets. At most ten times real speed, a request in flight
// would need over a second of real time to run into one of the app's own
// timeouts on it (10 s and up, the probe's aside: see
// `startSessionOnTestClock`).
const CLOCK_STEP_MS = 1_000;
const CLOCK_STEP_PAUSE_MS = 100;

/**
 * Move the page's clock `ms` forward, a step at a time, so every timer due on
 * the way fires and a request it sends has real time to be answered before
 * the next jump. The page must be on Playwright's clock
 * (`startSessionOnTestClock`).
 */
async function advanceClock(page: Page, ms: number): Promise<void> {
  for (let advanced = 0; advanced < ms; advanced += CLOCK_STEP_MS) {
    await page.clock.fastForward(Math.min(CLOCK_STEP_MS, ms - advanced));
    await page.waitForTimeout(CLOCK_STEP_PAUSE_MS);
  }
}

/**
 * `advanceClock` until `condition` holds. Fails once `maxMs` of page time has
 * gone by without it.
 */
async function advanceClockUntil(
  page: Page,
  condition: () => boolean | Promise<boolean>,
  maxMs: number,
  describeState: () => string,
): Promise<void> {
  let advanced = 0;
  while (!(await condition())) {
    if (advanced >= maxMs) {
      throw new Error(
        `Still waiting after ${advanced / 1000} s of page time: ${describeState()}`,
      );
    }
    await advanceClock(page, CLOCK_STEP_MS);
    advanced += CLOCK_STEP_MS;
  }
}

/** Whether the app has called itself offline (the Onyx `network` key). */
async function isAppOffline(page: Page): Promise<boolean> {
  const network = await readOnyx<{isOffline?: boolean}>(
    page,
    ONYX_KEYS.NETWORK,
  );
  return network?.isOffline === true;
}

/**
 * `startSession` on a page that runs on Playwright's clock, for a test that
 * moves it with `advanceClock`. The app's reachability probe is answered here
 * at once: left to the dev API, a probe still in flight when the clock jumps
 * could time out and take the app offline on its own. The returned switch
 * makes it fail instead, the way a dead network does.
 */
async function startSessionOnTestClock(
  page: Page,
  session: SessionPage,
): Promise<{sessionId: string; setApiReachable: (reachable: boolean) => void}> {
  let isApiReachable = true;
  await page.clock.install();
  await page.route(HEALTHZ_PATH, route =>
    isApiReachable
      ? route.fulfill({
          status: 200,
          headers: {
            'content-type': 'application/json',
            'access-control-allow-origin': '*',
          },
          body: JSON.stringify({ok: true}),
        })
      : route.abort('failed'),
  );
  const sessionId = await startSession(page, session);
  return {
    sessionId,
    setApiReachable: reachable => {
      isApiReachable = reachable;
    },
  };
}

// A live session's create and its debounced flushes carry `ongoing: true`;
// its finalize (Save) carries `ongoing: false` and, like them, `sessionIsLive`.
const isLiveFlushWithDrinks = (body: SessionUpdateBody, sessionId: string) =>
  body.sessionId === sessionId &&
  !!body.session?.ongoing &&
  Object.keys(body.session?.drinks ?? {}).length > 0;

const isFinalize = (body: SessionUpdateBody, sessionId: string) =>
  body.sessionId === sessionId && body.session?.ongoing === false;

test.describe('request queue failure handling', () => {
  test('sends a rejected write once, rolls it back, and lets the write behind it through at once', async ({
    authedPage: page,
  }) => {
    const session = new SessionPage(page);
    let sessionId = '';
    try {
      sessionId = await startSession(page, session);

      // Every live flush of this session is rejected outright; the create
      // before it and the finalize after it reach the real API.
      const seen = await interceptSessionUpdates(page, body =>
        isLiveFlushWithDrinks(body, sessionId) ? {status: 422} : undefined,
      );
      const liveFlushes = () =>
        seen.filter(update => update.ongoing && update.drinks > 0);

      const unitsBefore = Number(await session.totalUnits().innerText());
      await session.logOneDrink();
      await expect
        .poll(async () => Number(await session.totalUnits().innerText()))
        .toBeGreaterThan(unitsBefore);
      const loggedUnits = await session.totalUnits().innerText();

      // The debounced flush goes out, is rejected, and its failure data
      // re-arms the persist; that loop is capped at three drops. Each drop is
      // a single attempt: no retry of a known rejection.
      await expect.poll(() => liveFlushes().length, {timeout: 10_000}).toBe(3);
      await page.waitForTimeout(2_500);
      expect(liveFlushes()).toHaveLength(3);
      expect(liveFlushes().every(update => update.status === 422)).toBe(true);
      // Three drops fit in a couple of debounce windows, not a backoff.
      const first = liveFlushes().at(0)?.at ?? 0;
      const last = liveFlushes().at(-1)?.at ?? 0;
      expect(last - first).toBeLessThan(6_000);

      // The finalize queued behind the rejected flush must not wait through
      // the backoff: it reaches the server within seconds of the tap.
      const savedAt = Date.now();
      await session.save();
      const finalize = seen.find(update => !update.ongoing);
      expect(finalize?.status).toBe(200);
      expect((finalize?.at ?? Infinity) - savedAt).toBeLessThan(5_000);
      // The drink survived the dropped flushes: the finalize carried it.
      expect(finalize?.drinks).toBe(1);

      await session.openEditFromSummary();
      await expect(session.totalUnits()).toHaveText(loggedUnits);
    } finally {
      await deleteSessionBestEffort(page, session);
    }
  });

  test('keeps a write queued through a transient 408, 425, 429, 503 and no response, and delivers it once the server recovers', async ({
    authedPage: page,
  }) => {
    const session = new SessionPage(page);
    try {
      const sessionId = await startSession(page, session);

      // The finalize meets each transient failure in turn, one per attempt,
      // then the server is healthy again. Five failures are a few seconds of
      // backoff, well short of the budget.
      const failures: Injection[] = [
        {status: 408},
        {status: 425},
        {status: 429},
        {status: 503},
        {abort: true},
      ];
      const seen = await interceptSessionUpdates(page, (body, all) => {
        if (!isFinalize(body, sessionId)) {
          return undefined;
        }
        // `all` already holds this attempt.
        const attempt = all.filter(update => !update.ongoing).length;
        return failures[attempt - 1];
      });

      const unitsBefore = Number(await session.totalUnits().innerText());
      await session.logOneDrink();
      await expect
        .poll(async () => Number(await session.totalUnits().innerText()))
        .toBeGreaterThan(unitsBefore);
      const loggedUnits = await session.totalUnits().innerText();

      // `save()` resolves only on a 2xx from the update endpoint.
      await session.save();
      const finalizes = seen.filter(update => !update.ongoing);
      // Every failure was injected, the write stayed queued through all of
      // them (-1 is the attempt that got no response), and the attempt after
      // them delivered it.
      expect(finalizes.map(update => update.status)).toEqual([
        408, 425, 429, 503, -1, 200,
      ]);
      expect(finalizes.map(update => update.injected)).toEqual([
        true,
        true,
        true,
        true,
        true,
        false,
      ]);
      expect(finalizes.at(-1)?.drinks).toBe(1);

      await session.openEditFromSummary();
      await expect(session.totalUnits()).toHaveText(loggedUnits);
    } finally {
      await deleteSessionBestEffort(page, session);
    }
  });

  test('keeps a write whose whole retry budget burned on 408, and the next reconnection delivers it', async ({
    authedPage: page,
  }) => {
    // The whole backoff, the stall after it and a probe cycle, about 80 s of
    // page time, go by on the test's clock in about 10 s.
    test.setTimeout(60_000);
    const session = new SessionPage(page);
    try {
      const {sessionId, setApiReachable} = await startSessionOnTestClock(
        page,
        session,
      );

      // Every finalize attempt times out at the edge until the server
      // "recovers" below.
      let serverRecovered = false;
      const seen = await interceptSessionUpdates(page, body =>
        isFinalize(body, sessionId) && !serverRecovered
          ? {status: 408}
          : undefined,
      );
      const finalizes = () => seen.filter(update => !update.ongoing);

      const unitsBefore = Number(await session.totalUnits().innerText());
      await session.logOneDrink();
      await expect
        .poll(async () => Number(await session.totalUnits().innerText()))
        .toBeGreaterThan(unitsBefore);
      const loggedUnits = await session.totalUnits().innerText();

      await session.saveButton().click();
      await expect(session.summaryScreen()).toBeVisible();

      const describeFinalizes = () =>
        `finalize attempts: ${JSON.stringify(finalizes())}`;

      // Initial attempt plus ten retries, then the queue stalls with the
      // write still persisted (never dropped) until the next flush trigger.
      await advanceClockUntil(
        page,
        () => finalizes().length >= 11,
        FULL_BACKOFF_MS + 15_000,
        describeFinalizes,
      );
      await advanceClock(page, 12_000);
      expect(finalizes()).toHaveLength(11);

      // A reconnection is one such trigger, and it hands the write a fresh
      // budget. Take the reachability probe down so the app goes offline
      // while the browser itself stays online, heal the server, then let the
      // probe bring the app back online.
      setApiReachable(false);
      await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
      // The probe runs every 20 s while the API counts as reachable.
      await advanceClockUntil(
        page,
        () => isAppOffline(page),
        45_000,
        () => 'the app never went offline',
      );
      serverRecovered = true;
      setApiReachable(true);
      // A failed probe is retried after 10 s.
      await advanceClockUntil(
        page,
        () => finalizes().some(update => update.status === 200),
        30_000,
        describeFinalizes,
      );
      expect(finalizes().find(update => update.status === 200)?.drinks).toBe(1);

      await session.openEditFromSummary();
      await expect(session.totalUnits()).toHaveText(loggedUnits);
    } finally {
      await deleteSessionBestEffort(page, session);
    }
  });
  test('re-sends a live flush on the cooldown once the server heals after the drop cap, with no user action', async ({
    authedPage: page,
  }) => {
    // Three drops at full speed, then the 30 s cooldown (see
    // `DrinkingSession.maybeResumeLiveSessionPersist`), which goes by on the
    // test's clock in a few seconds.
    test.setTimeout(60_000);
    const session = new SessionPage(page);
    try {
      const {sessionId} = await startSessionOnTestClock(page, session);

      let serverHealed = false;
      const seen = await interceptSessionUpdates(page, body =>
        isLiveFlushWithDrinks(body, sessionId) && !serverHealed
          ? {status: 422}
          : undefined,
      );
      const liveFlushes = () =>
        seen.filter(update => update.ongoing && update.drinks > 0);

      const unitsBefore = Number(await session.totalUnits().innerText());
      await session.logOneDrink();
      await expect
        .poll(async () => Number(await session.totalUnits().innerText()))
        .toBeGreaterThan(unitsBefore);
      const loggedUnits = await session.totalUnits().innerText();

      // The cap: three rejected flushes.
      await expect.poll(() => liveFlushes().length, {timeout: 10_000}).toBe(3);

      // The server heals, but nothing goes out inside the cooldown.
      serverHealed = true;
      await advanceClock(page, 25_000);
      expect(liveFlushes()).toHaveLength(3);

      // Once it is over, with no tap, the cooldown re-arm sends the buffer
      // and the server accepts it on the first attempt.
      await advanceClockUntil(
        page,
        () => liveFlushes().some(update => update.status === 200),
        20_000,
        () => `live flushes: ${JSON.stringify(liveFlushes())}`,
      );
      const resent = liveFlushes().find(update => update.status === 200);
      expect(resent?.drinks).toBe(1);
      expect(liveFlushes()).toHaveLength(4);

      // The session on the server now has the drink: the finalize is a plain
      // save, and the summary round trip shows the unit.
      await session.save();
      await session.openEditFromSummary();
      await expect(session.totalUnits()).toHaveText(loggedUnits);
    } finally {
      await deleteSessionBestEffort(page, session);
    }
  });
});
