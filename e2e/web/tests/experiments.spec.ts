import type {Page, Route} from '@playwright/test';
import {test, expect} from '../fixtures/sessionCleanup';
import {trackErrors} from '../fixtures/consoleErrors';
import {reachAuthenticatedApp} from '../fixtures/devGates';
import {
  overrideRemoteFeatureFlags,
  readPersistedFeatureFlags,
  readPersistedOnyxValue,
} from '../fixtures/featureFlags';
import {HomePage} from '../pages/HomePage';
import {PlusPage} from '../pages/PlusPage';
import {SessionPage} from '../pages/SessionPage';
import {TabNav} from '../pages/TabNav';

/**
 * Experiments and product events (docs/experiments.md). An experiment gives
 * `KIROKU_PLUS` to a share of accounts, which shows as the plan's row in
 * Settings, and the events the app counts reach `POST /v1/events` in batches
 * of a closed shape.
 *
 * Nothing here touches the shared account or the dev database for good. The
 * experiment, the flags and the setting that allows counting are put into this
 * page's app-open answer, `/v1/events` is answered here and never reaches a
 * server, and the sessions the last tests save are deleted after them.
 */

/** An Onyx update instruction as kiroku-api sends it (`src/lib/onyx.ts`). */
type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

type EventBatch = {events: Array<Record<string, unknown>>} & Record<
  string,
  unknown
>;

const EXPERIMENT_ID = 'e2e_plus_1';
const CHECK_ID = 'e2e_check_1';

// A batch leaves 10 s after its first event, and its request is given up after
// another 15 s.
const BATCH_TIMEOUT_MS = 30_000;
const SESSION_TEST_TIMEOUT_MS = 90_000;

function experiment(id: string, treatment: number): Record<string, unknown> {
  return {
    id,
    status: 'running',
    treatment,
    min_version: '1.0.0',
    started_at: 1_800_000_000_000,
    planned_end_at: 1_802_000_000_000,
    steps: [{at: 1_800_000_000_000, treatment}],
  };
}

function plusExperiment(treatment: number): Record<string, unknown> {
  return {KIROKU_PLUS: experiment(EXPERIMENT_ID, treatment)};
}

/**
 * Put `experiments` into the config and `preferences` over the account's own.
 * The feed's one-time screen counts as seen, because going past it for real
 * would write to the account. The account is made a non-member of Kiroku Plus,
 * whose row in Settings is there whatever the flag says.
 */
function withExperiments(
  experiments: Record<string, unknown>,
  preferences: Record<string, unknown> = {},
) {
  return (updates: OnyxUpdate[]): OnyxUpdate[] => {
    const config = updates.find(({key}) => key === 'config');
    return [
      ...updates.filter(update => update !== config),
      {
        onyxMethod: 'set',
        key: 'config',
        value: {...(config?.value as object | undefined), experiments},
      },
      {
        onyxMethod: 'merge',
        key: 'preferences',
        value: {feed_intro_seen_at: 1_800_000_000_000, ...preferences},
      },
      {onyxMethod: 'merge', key: 'private_userData', value: {plus: null}},
    ];
  };
}

/** Open Home once the app has stored `flags` and what `transform` put in. */
async function openHome(
  page: Page,
  flags: Record<string, unknown>,
  transform: ReturnType<typeof withExperiments>,
): Promise<HomePage> {
  await overrideRemoteFeatureFlags(page, flags, {transformOnyxData: transform});
  const homePage = new HomePage(page);
  await homePage.goto();
  await expect(homePage.screen()).toBeVisible();
  await expect.poll(() => readPersistedFeatureFlags(page)).toEqual(flags);
  return homePage;
}

/**
 * Open Home with events counted, and the account in the experiment that changes
 * nothing.
 *
 * Launches twice. The first launch starts from what the cached sign-in stored,
 * where the account hasn't said yes, so the app counts nothing about it. The
 * second is the first one that starts with the yes on the device.
 */
async function openHomeCounting(page: Page): Promise<HomePage> {
  const homePage = await openHome(
    page,
    {EXPERIMENTS: true, PRODUCT_EVENTS: true},
    withExperiments(
      {AA_CHECK: experiment(CHECK_ID, 100)},
      {usage_data_enabled: true},
    ),
  );
  await expect
    .poll(async () => {
      const preferences = await readPersistedOnyxValue(page, 'preferences');
      return preferences?.usage_data_enabled;
    })
    .toBe(true);
  await page.reload();
  await reachAuthenticatedApp(page);
  await expect(homePage.feed()).toBeVisible();
  return homePage;
}

/** Open the Settings tab, where the plan's row is what the flag changes. */
async function openSettings(page: Page): Promise<PlusPage> {
  const tabs = new TabNav(page);
  await tabs.open('Settings');
  await expect(tabs.tabScreen('Settings')).toBeVisible();
  return new PlusPage(page);
}

/** Answer `POST /v1/events` here, and keep every batch that was posted. */
async function answerEvents(
  page: Page,
  answer: (route: Route) => Promise<void>,
): Promise<EventBatch[]> {
  const batches: EventBatch[] = [];
  await page.route(
    url => url.pathname.endsWith('/v1/events'),
    async route => {
      batches.push(route.request().postDataJSON() as EventBatch);
      await answer(route);
    },
  );
  return batches;
}

function namesIn(batches: EventBatch[]): unknown[] {
  return batches.flatMap(({events}) => events.map(({name}) => name));
}

/** What every event called `name` said, in the order they were posted. */
function propsIn(batches: EventBatch[], name: string): unknown[] {
  return batches
    .flatMap(({events}) => events)
    .filter(event => event.name === name)
    .map(({props}) => props);
}

/**
 * The events of §3.1 and what each may say, written down again on purpose: read
 * from the app, this list would follow a mistake there.
 */
const MODE = /^(live|past)$/;
const SECONDS = /^\d{1,5}$/;
const EVENT_PROPS: Record<string, Record<string, RegExp>> = {
  experiment_exposed: {
    flag: /^(AA_CHECK|KIROKU_PLUS|KIROKU_PLUS_B)$/,
    experiment: /^[a-z][a-z0-9_]{0,39}$/,
    group: /^(control|treatment)$/,
  },
  app_opened: {start: /^(cold|resume)$/},
  tab_viewed: {tab: /^(home|friends|statistics|settings)$/},
  logging_opened: {mode: MODE},
  logging_first_drink: {mode: MODE, seconds: SECONDS},
  logging_finished: {
    mode: MODE,
    outcome: /^(saved|discarded)$/,
    seconds: SECONDS,
  },
};

function expectClosedShape(batches: EventBatch[]) {
  for (const {events, ...rest} of batches) {
    expect(rest).toEqual({
      app_version: expect.stringMatching(/^\d+\.\d+\.\d+(-\d+)?$/) as unknown,
      device_platform: 'web',
      install: expect.stringMatching(/^(store|internal|adhoc|dev)$/) as unknown,
    });
    expect(events.length).toBeGreaterThan(0);
    expect(events.length).toBeLessThanOrEqual(50);
    for (const {props, ...event} of events) {
      expect(event).toEqual({
        id: expect.stringMatching(/^[A-Za-z0-9-]{8,40}$/) as unknown,
        name: expect.any(String) as unknown,
        age_ms: expect.any(Number) as unknown,
      });
      expect(Number(event.age_ms)).toBeGreaterThanOrEqual(0);
      const rules = EVENT_PROPS[String(event.name)];
      expect(rules, `${String(event.name)} is on the list`).toBeDefined();
      const values = props as Record<string, unknown>;
      expect(Object.keys(values).sort()).toEqual(Object.keys(rules).sort());
      for (const [prop, rule] of Object.entries(rules)) {
        expect(String(values[prop])).toMatch(rule);
      }
    }
  }
}

test.describe('an experiment on Kiroku Plus', () => {
  test('shows the plan to an account in treatment', async ({
    authedPage: page,
  }) => {
    const errors = trackErrors(page);
    await openHome(
      page,
      {EXPERIMENTS: true},
      withExperiments(plusExperiment(100)),
    );
    const plus = await openSettings(page);
    await expect(plus.settingsRow()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  // The ways to be without the plan while the experiment is in the config.
  for (const {name, flags, treatment} of [
    {
      name: 'an account in control',
      flags: {EXPERIMENTS: true},
      treatment: 0,
    },
    {
      name: 'anybody once a remote false is set',
      flags: {EXPERIMENTS: true, KIROKU_PLUS: false},
      treatment: 100,
    },
    {
      name: 'anybody while EXPERIMENTS is off',
      flags: {EXPERIMENTS: false},
      treatment: 100,
    },
  ]) {
    test(`does not show it to ${name}`, async ({authedPage: page}) => {
      await openHome(page, flags, withExperiments(plusExperiment(treatment)));
      const plus = await openSettings(page);
      await expect(plus.settingsRow()).toHaveCount(0);
    });
  }
});

test.describe('product events', () => {
  test('are posted in the closed shape', async ({authedPage: page}) => {
    test.setTimeout(SESSION_TEST_TIMEOUT_MS);
    const batches = await answerEvents(page, route =>
      route.fulfill({status: 200, json: {accepted: 1, dropped: 0}}),
    );
    await openHomeCounting(page);
    const tabs = new TabNav(page);
    await tabs.open('Settings');
    await expect(tabs.tabScreen('Settings')).toBeVisible();

    await expect
      .poll(() => namesIn(batches), {timeout: BATCH_TIMEOUT_MS})
      .toEqual(
        expect.arrayContaining([
          'app_opened',
          'tab_viewed',
          'experiment_exposed',
        ]),
      );
    expectClosedShape(batches);

    expect(propsIn(batches, 'app_opened')).toEqual([{start: 'cold'}]);
    expect(propsIn(batches, 'tab_viewed').slice(-2)).toEqual([
      {tab: 'home'},
      {tab: 'settings'},
    ]);
    // Nothing is sent twice once the server has taken it.
    const ids = batches.flatMap(({events}) => events.map(({id}) => id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  // One launch, in which the yes arrives with the answer to the app opening. The
  // group without the plan has to be counted just like the one with it.
  for (const {group, checkGroup, treatment} of [
    {group: 'treatment', checkGroup: 'control', treatment: 100},
    {group: 'control', checkGroup: 'treatment', treatment: 0},
  ]) {
    test(`count an account in ${group} once per launch`, async ({
      authedPage: page,
    }) => {
      test.setTimeout(SESSION_TEST_TIMEOUT_MS);
      const batches = await answerEvents(page, route =>
        route.fulfill({status: 200, json: {accepted: 1, dropped: 0}}),
      );
      const homePage = await openHome(
        page,
        {EXPERIMENTS: true, PRODUCT_EVENTS: true},
        withExperiments(
          {
            ...plusExperiment(treatment),
            AA_CHECK: experiment(CHECK_ID, 100 - treatment),
          },
          {usage_data_enabled: true},
        ),
      );
      await expect
        .poll(() => namesIn(batches), {timeout: BATCH_TIMEOUT_MS})
        .toContain('experiment_exposed');

      // Coming back to Home isn't a second time. The tabs leave in a later
      // batch, which would carry another exposure too.
      const plus = await openSettings(page);
      await expect(plus.settingsRow()).toHaveCount(treatment ? 1 : 0);
      const tabs = new TabNav(page);
      await tabs.open('Home');
      await expect(homePage.screen()).toBeVisible();
      await expect
        .poll(() => propsIn(batches, 'tab_viewed').slice(-2), {
          timeout: BATCH_TIMEOUT_MS,
        })
        .toEqual([{tab: 'settings'}, {tab: 'home'}]);

      expect(propsIn(batches, 'experiment_exposed')).toEqual([
        {flag: 'AA_CHECK', experiment: CHECK_ID, group: checkGroup},
        {flag: 'KIROKU_PLUS', experiment: EXPERIMENT_ID, group},
      ]);
      expectClosedShape(batches);
    });
  }

  test('are not collected without a yes', async ({authedPage: page}) => {
    const batches = await answerEvents(page, route =>
      route.fulfill({status: 200, json: {accepted: 1, dropped: 0}}),
    );
    await openHome(
      page,
      {EXPERIMENTS: true, PRODUCT_EVENTS: true},
      withExperiments(plusExperiment(100), {usage_data_enabled: false}),
    );
    // A batch would leave 10 s after the first event, which is the app opening.
    await page.waitForTimeout(12_000);
    expect(batches).toEqual([]);
  });

  test('do not hold up a drink while the server refuses them', async ({
    authedPage: page,
    sessionCleanup,
  }) => {
    test.setTimeout(SESSION_TEST_TIMEOUT_MS);
    const batches = await answerEvents(page, route =>
      route.fulfill({status: 500, json: {}}),
    );
    await openHomeCounting(page);
    const session = new SessionPage(page);
    await session.startLiveSession();
    sessionCleanup.add(session.currentSessionId());
    await session.logOneDrink();
    await session.save();
    await expect(session.detailDrinkRows()).toHaveCount(1);

    // Everything refused before is still there and goes out again.
    await expect
      .poll(() => namesIn(batches.slice(-1)), {timeout: BATCH_TIMEOUT_MS})
      .toEqual(
        expect.arrayContaining([
          'app_opened',
          'logging_opened',
          'logging_first_drink',
          'logging_finished',
        ]),
      );
    expectClosedShape(batches);
  });

  test('do not hold up a drink while the server never answers', async ({
    authedPage: page,
    sessionCleanup,
  }) => {
    test.setTimeout(SESSION_TEST_TIMEOUT_MS);
    const unanswered: Route[] = [];
    let isOver = false;
    const batches = await answerEvents(page, async route => {
      if (isOver) {
        await route.abort();
        return;
      }
      unanswered.push(route);
    });
    try {
      await openHomeCounting(page);
      await expect
        .poll(() => namesIn(batches), {timeout: BATCH_TIMEOUT_MS})
        .toContain('app_opened');

      // That request is out, and stays out while a session is logged.
      const session = new SessionPage(page);
      await session.startLiveSession();
      sessionCleanup.add(session.currentSessionId());
      await session.logOneDrink();
      await session.save();
      await expect(session.detailDrinkRows()).toHaveCount(1);
      expectClosedShape(batches);
    } finally {
      // The cleanup waits for every request a route still holds, and it leaves
      // the page first, on which the app sends what it has once more.
      isOver = true;
      await Promise.all(
        unanswered.map(route => route.abort().catch(() => undefined)),
      );
    }
  });
});
