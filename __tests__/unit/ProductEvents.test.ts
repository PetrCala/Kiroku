/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Product events on their way out (docs/experiments.md §3). They count how
 * somebody uses a drinking log, so what's tested is mostly what they must not
 * do: leave without consent, carry anything off the list, go out under another
 * account, or get in the way of the app.
 *
 * Every test loads the modules afresh through `launch`, one call per run of the
 * app. Onyx is a small stand-in that outlives a launch the way storage does and
 * answers when the test says so, since on a device its keys hydrate in any order.
 */
import type * as FeatureFlagsModule from '@libs/FeatureFlags';
import type * as ProductEventsModule from '@libs/ProductEvents';
import type * as EventBufferModule from '@libs/ProductEvents/EventBuffer';
import type * as LoggingFlowModule from '@libs/ProductEvents/LoggingFlow';
import type reportExposureFunction from '@libs/ProductEvents/reportExposure';
import NAVIGATORS from '@src/NAVIGATORS';
import ONYXKEYS from '@src/ONYXKEYS';
import SCREENS from '@src/SCREENS';
import type {DrinkingSession} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import pkg from '../../package.json';

type Listener = (value: unknown) => void;
type SentEvent = {
  id: string;
  name: string;
  age_ms: number;
  props: Record<string, unknown>;
};
type SentBody = {events: SentEvent[]} & Record<string, unknown>;
type StoredEvents = {
  accountID: string;
  events: Array<{
    id: string;
    name: string;
    at: number;
    props: Record<string, unknown>;
  }>;
};

const START = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;

const USER = 'uid-one';
const OTHER_USER = 'uid-two';

const KEY = ONYXKEYS.WAITING_PRODUCT_EVENTS;

/** What the device holds between launches. */
const mockStorage: Record<string, unknown> = {};
let mockOnyxListeners: Record<string, Listener[]> = {};
const mockOnyxSet = jest.fn<Promise<void>, [string, unknown]>();
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connectWithoutView: ({
      key,
      callback,
    }: {
      key: string;
      callback: Listener;
    }) => {
      (mockOnyxListeners[key] ??= []).push(callback);
    },
    set: (key: string, value: unknown) => mockOnyxSet(key, value),
  },
}));

let mockAppStateListeners: Listener[] = [];
const mockAppState = {
  currentState: 'active',
  addEventListener: (_: string, listener: Listener) => {
    mockAppStateListeners.push(listener);
    return {remove: () => {}};
  },
};
jest.mock('react-native', () => ({AppState: mockAppState}));

// Off on web, where the tests below say so.
let mockCanStoreEvents = true;
jest.mock('@libs/ProductEvents/canStoreEvents', () => ({
  __esModule: true,
  get default() {
    return mockCanStoreEvents;
  },
}));

// The write queue is empty here. `ProductEventsConsentWrite` has the real one.
jest.mock('@userActions/PersistedRequests', () => ({
  getUnanswered: () => [],
  subscribe: () => () => {},
}));

const mockGetIdToken = jest.fn<Promise<string>, [boolean?]>();
const mockSignOut = jest.fn();
let mockCurrentUser: {uid: string; getIdToken: typeof mockGetIdToken} | null =
  null;
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: mockCurrentUser, signOut: mockSignOut}),
}));

const mockGetEnvironment = jest.fn<Promise<string>, []>();
jest.mock('@libs/Environment/Environment', () => ({
  getEnvironment: () => mockGetEnvironment(),
}));
jest.mock('@libs/ApiUtils', () => ({getKirokuApiRoot: () => 'https://api'}));
const mockGetPlatform = jest.fn(() => 'iOS');
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => mockGetPlatform(),
}));

const mockLogAlert = jest.fn();
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {alert: mockLogAlert, info: jest.fn(), warn: jest.fn()},
}));

const mockFetch = jest.fn<Promise<unknown>, [string, RequestInit]>();
const realFetch = global.fetch;

let ProductEvents: typeof ProductEventsModule;
let EventBuffer: typeof EventBufferModule;
let LoggingFlow: typeof LoggingFlowModule;
let FeatureFlags: typeof FeatureFlagsModule;
let reportExposure: typeof reportExposureFunction;

/** A server that answers with `status`, and with `readBody` when it's read. */
function answer(
  status: number,
  readBody: () => Promise<unknown> = () =>
    Promise.resolve({accepted: 1, dropped: 0}),
) {
  return () =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: readBody,
    });
}

/** How kiroku-api answers a token that has expired: with a 200. */
const answerExpiredToken = answer(200, () =>
  Promise.resolve({jsonCode: 407, onyxData: []}),
);

function never<TValue>(): Promise<TValue> {
  return new Promise(() => {});
}

/** Let every promise that can settle do so, without moving the clock. */
function settle(): Promise<void> {
  return jest.advanceTimersByTimeAsync(0);
}

function onyxChanged(key: string, value: unknown) {
  mockStorage[key] = value;
  (mockOnyxListeners[key] ?? []).forEach(listener => listener(value));
}

function setConfig(flags: Record<string, unknown> | undefined) {
  onyxChanged(ONYXKEYS.CONFIG, flags && {feature_flags: flags});
}

function setPreferences(isUsageDataEnabled: unknown) {
  onyxChanged(ONYXKEYS.PREFERENCES, {usage_data_enabled: isUsageDataEnabled});
}

/** What the auth listener in `src/setup` does. */
function signInAs(uid: string | null) {
  mockCurrentUser = uid ? {uid, getIdToken: mockGetIdToken} : null;
  FeatureFlags.setAccountID(uid);
}

function moveApp(state: 'active' | 'inactive' | 'background') {
  mockAppStateListeners.forEach(listener => listener(state));
}

/** Start the app, up to where storage and Firebase have yet to answer. */
function launch() {
  mockOnyxListeners = {};
  mockAppStateListeners = [];
  jest.isolateModules(() => {
    /* eslint-disable global-require, @typescript-eslint/no-require-imports -- a fresh copy per launch */
    FeatureFlags = require('@libs/FeatureFlags') as typeof FeatureFlagsModule;
    ProductEvents =
      require('@libs/ProductEvents') as typeof ProductEventsModule;
    EventBuffer =
      require('@libs/ProductEvents/EventBuffer') as typeof EventBufferModule;
    LoggingFlow =
      require('@libs/ProductEvents/LoggingFlow') as typeof LoggingFlowModule;
    reportExposure = (
      require('@libs/ProductEvents/reportExposure') as {
        default: typeof reportExposureFunction;
      }
    ).default;
    /* eslint-enable global-require, @typescript-eslint/no-require-imports */
  });
  ProductEvents.init();
}

function hydrate(key: string) {
  onyxChanged(key, mockStorage[key]);
}

/** Start the app for a signed-in user, with everything known at once. */
function launchReady({uid = USER}: {uid?: string} = {}) {
  launch();
  signInAs(uid);
  hydrate(ONYXKEYS.CONFIG);
  hydrate(ONYXKEYS.PREFERENCES);
  hydrate(KEY);
}

/** Get what the launch itself counted (`app_opened`) out of the way. */
async function launchAndClear() {
  launchReady();
  await jest.advanceTimersByTimeAsync(10 * SECOND);
  mockFetch.mockClear();
  mockOnyxSet.mockClear();
}

/** An event that is easy to tell apart: `seconds` is the only thing that varies. */
function logNumbered(number: number) {
  EventBuffer.log('logging_first_drink', {mode: 'live', seconds: number});
}

function bodies(): SentBody[] {
  return mockFetch.mock.calls.map(
    ([, init]) => JSON.parse(init.body as string) as SentBody,
  );
}

function sentEvents(): SentEvent[] {
  return bodies().flatMap(({events}) => events);
}

function sentNumbers(): unknown[] {
  return sentEvents().map(({props}) => props.seconds);
}

function stored(): StoredEvents | null | undefined {
  return mockStorage[KEY] as StoredEvents | null | undefined;
}

function storedNumbers(): unknown[] | undefined {
  return stored()?.events.map(({props}) => props.seconds);
}

/** What `logNumbered` leaves in storage. */
function storedEvent(number: number, changes: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    name: 'logging_first_drink',
    at: START - MINUTE,
    props: {mode: 'live', seconds: number},
    ...changes,
  };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(START);
  Object.keys(mockStorage).forEach(key => delete mockStorage[key]);
  mockStorage[ONYXKEYS.CONFIG] = {feature_flags: {PRODUCT_EVENTS: true}};
  mockStorage[ONYXKEYS.PREFERENCES] = {usage_data_enabled: true};
  mockAppState.currentState = 'active';
  mockCanStoreEvents = true;
  mockOnyxSet.mockReset().mockImplementation((key, value) => {
    onyxChanged(key, value);
    return Promise.resolve();
  });
  mockFetch.mockReset().mockImplementation(answer(200));
  mockGetIdToken.mockReset().mockResolvedValue('token-one');
  mockGetEnvironment.mockReset().mockResolvedValue('production');
  mockGetPlatform.mockReset().mockReturnValue('iOS');
  global.fetch = mockFetch as unknown as typeof fetch;
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  // No counter may ever do either, whatever the test put it through.
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(mockLogAlert).not.toHaveBeenCalled();
});

afterAll(() => {
  global.fetch = realFetch;
});

describe('a batch', () => {
  it('has exactly the shape of the spec', async () => {
    launchReady();
    await jest.advanceTimersByTimeAsync(4 * SECOND);
    EventBuffer.log('logging_finished', {
      mode: 'past',
      outcome: 'saved',
      seconds: 90,
    });
    await jest.advanceTimersByTimeAsync(6 * SECOND);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api/v1/events');
    expect(init.method).toBe('post');
    expect(init.headers).toEqual({
      Authorization: 'Bearer token-one',
      'Content-Type': 'application/json',
      'X-Kiroku-Client': `${pkg.version} ios store`,
    });
    const id = expect.stringMatching(/^[A-Za-z0-9-]{8,40}$/) as string;
    expect(bodies()).toEqual([
      {
        app_version: pkg.version,
        device_platform: 'ios',
        install: 'store',
        events: [
          {id, name: 'app_opened', age_ms: 10_000, props: {start: 'cold'}},
          {
            id,
            name: 'logging_finished',
            age_ms: 6_000,
            props: {mode: 'past', outcome: 'saved', seconds: 90},
          },
        ],
      },
    ]);
  });

  it.each([
    ['iOS', 'staging', 'ios', 'internal'],
    ['Android', 'production', 'android', 'store'],
    ['Android', 'adhoc', 'android', 'adhoc'],
    ['Web', 'development', 'web', 'dev'],
    ['Web', 'test', 'web', 'dev'],
  ])(
    'from %s in %s says %s and %s',
    async (platform, environment, devicePlatform, install) => {
      mockGetPlatform.mockReturnValue(platform);
      mockGetEnvironment.mockResolvedValue(environment);
      launchReady();
      await jest.advanceTimersByTimeAsync(10 * SECOND);

      expect(bodies()).toEqual([
        expect.objectContaining({device_platform: devicePlatform, install}),
      ]);
    },
  );

  it('never says an event is from the future', async () => {
    launchReady();
    jest.setSystemTime(START - 60 * MINUTE);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentEvents()[0].age_ms).toBe(0);
  });
});

describe('what may be logged', () => {
  const logAnything = (name: unknown, props?: unknown) =>
    (EventBuffer.log as (eventName: unknown, eventProps?: unknown) => void)(
      name,
      props,
    );

  it.each([
    [
      'experiment_exposed',
      {flag: 'SESSION_FEED', experiment: 'feed_1', group: 'control'},
    ],
    ['app_opened', {start: 'resume'}],
    ['tab_viewed', {tab: 'friends'}],
    ['logging_opened', {mode: 'past'}],
    ['logging_first_drink', {mode: 'live', seconds: 3600}],
    ['logging_finished', {mode: 'live', outcome: 'discarded', seconds: 86400}],
  ])('%s with its own properties', async (name, props) => {
    await launchAndClear();
    logAnything(name, props);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentEvents()).toEqual([expect.objectContaining({name, props})]);
  });

  it.each([
    ['an event off the list', 'drink_added', {mode: 'live'}],
    ['a name from the object prototype', 'constructor', {}],
    ['no name', undefined, {}],
    ['no properties', 'app_opened', undefined],
    ['a missing property', 'logging_finished', {mode: 'live', seconds: 3}],
    ['a word off the list', 'tab_viewed', {tab: 'Petr drank 7 beers'}],
    [
      'a number below the range',
      'logging_first_drink',
      {mode: 'live', seconds: -1},
    ],
    ['a number above it', 'logging_first_drink', {mode: 'live', seconds: 3601}],
    ['a fraction', 'logging_first_drink', {mode: 'live', seconds: 1.5}],
    [
      'a number in a string',
      'logging_first_drink',
      {mode: 'live', seconds: '3'},
    ],
    [
      'a flag that is not ready for an experiment',
      'experiment_exposed',
      {flag: 'SESSION_OPS', experiment: 'ops_1', group: 'control'},
    ],
    [
      'an experiment id that is no id',
      'experiment_exposed',
      {flag: 'AA_CHECK', experiment: 'At home', group: 'control'},
    ],
  ])('nothing with %s', async (_, name, props) => {
    await launchAndClear();
    logAnything(name, props);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('nothing besides the properties of the event', async () => {
    await launchAndClear();
    logAnything('app_opened', {start: 'cold', note: 'secret', uid: USER});
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentEvents()[0].props).toEqual({start: 'cold'});
    expect(JSON.stringify(bodies())).not.toContain(USER);
  });
});

describe('without a yes to everything', () => {
  it.each([
    ['the flag is off', {}, true, USER],
    ['the flag was switched off remotely', {PRODUCT_EVENTS: false}, true, USER],
    ['the setting is off', {PRODUCT_EVENTS: true}, false, USER],
    ['the setting was never touched', {PRODUCT_EVENTS: true}, undefined, USER],
    ['the setting is not a boolean', {PRODUCT_EVENTS: true}, 'true', USER],
    ['nobody is signed in', {PRODUCT_EVENTS: true}, true, null],
  ])('nothing is sent or stored when %s', async (_, flags, setting, uid) => {
    launch();
    signInAs(uid);
    setConfig(flags);
    setPreferences(setting);
    hydrate(KEY);
    logNumbered(1);
    moveApp('background');
    await jest.advanceTimersByTimeAsync(MINUTE);
    moveApp('active');
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockOnyxSet).not.toHaveBeenCalled();
  });

  it('does nothing before it was started', async () => {
    jest.isolateModules(() => {
      EventBuffer =
        // eslint-disable-next-line global-require, @typescript-eslint/no-require-imports -- a copy nobody has started
        require('@libs/ProductEvents/EventBuffer') as typeof EventBufferModule;
    });
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(EventBuffer.isOff()).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('whether usage may be recorded elsewhere', () => {
  it('only is with a yes to everything', () => {
    launchReady();
    expect(ProductEvents.mayRecordUsage()).toBe(true);
  });

  it.each([
    ['the flag is off', ONYXKEYS.CONFIG, {}],
    ['the person said no', ONYXKEYS.PREFERENCES, {usage_data_enabled: false}],
    ['the person was never asked', ONYXKEYS.PREFERENCES, {}],
  ])('is not when %s', (_case, key, value) => {
    mockStorage[key] = value;
    launchReady();
    expect(ProductEvents.mayRecordUsage()).toBe(false);
  });

  // Events wait in memory for the answer. A session couldn't take it back.
  it('is not while any of the answers is missing', () => {
    launch();
    expect(ProductEvents.mayRecordUsage()).toBe(false);
    hydrate(ONYXKEYS.PREFERENCES);
    signInAs(USER);
    expect(ProductEvents.mayRecordUsage()).toBe(false);
    hydrate(ONYXKEYS.CONFIG);
    expect(ProductEvents.mayRecordUsage()).toBe(true);
  });
});

describe('the first moment of a run', () => {
  const steps: Record<string, () => void> = {
    account: () => signInAs(USER),
    config: () => hydrate(ONYXKEYS.CONFIG),
    preferences: () => hydrate(ONYXKEYS.PREFERENCES),
    leftover: () => hydrate(KEY),
  };

  it.each([
    [['account', 'config', 'preferences', 'leftover']],
    [['leftover', 'preferences', 'config', 'account']],
    [['preferences', 'account', 'leftover', 'config']],
    [['config', 'leftover', 'account', 'preferences']],
  ])('is counted when the answers come as %j', async order => {
    mockStorage[KEY] = {accountID: USER, events: [storedEvent(7)]};
    launch();
    logNumbered(1);
    for (const step of order) {
      expect(mockFetch).not.toHaveBeenCalled();
      steps[step]();
      // eslint-disable-next-line no-await-in-loop -- the answers come one after another
      await jest.advanceTimersByTimeAsync(SECOND);
    }
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentEvents().map(({name}) => name)).toEqual([
      'logging_first_drink',
      'app_opened',
      'logging_first_drink',
    ]);
    expect(sentNumbers()).toEqual([7, undefined, 1]);
    expect(stored()).toBeNull();
  });

  it('is forgotten when the answer is no', async () => {
    launch();
    logNumbered(1);
    signInAs(USER);
    hydrate(ONYXKEYS.CONFIG);
    setPreferences(false);
    setPreferences(true);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('stays on this device while there is no answer', async () => {
    launch();
    signInAs(USER);
    onyxChanged(ONYXKEYS.PREFERENCES, undefined);
    hydrate(ONYXKEYS.CONFIG);
    logNumbered(1);
    moveApp('background');
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockOnyxSet).not.toHaveBeenCalled();
  });
});

describe('a yes given during the run', () => {
  const session: DrinkingSession = {
    id: 'session',
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    type: 'live',
  };

  /** Everything known, for an account whose stored preferences are `stored`. */
  async function launchWith(preferences: unknown) {
    launch();
    signInAs(USER);
    hydrate(ONYXKEYS.CONFIG);
    onyxChanged(ONYXKEYS.PREFERENCES, preferences);
    hydrate(KEY);
    await jest.advanceTimersByTimeAsync(MINUTE);
  }

  it.each([
    ['has no preferences at all', undefined],
    ['has none yet', null],
    ['has never answered', {}],
    ['has said no', {usage_data_enabled: false}],
  ])('counts from that moment when the account %s', async (_, preferences) => {
    await launchWith(preferences);
    logNumbered(1);
    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    moveApp('background');
    moveApp('active');
    await jest.advanceTimersByTimeAsync(MINUTE);

    setPreferences(true);
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockOnyxSet).not.toHaveBeenCalled();

    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(sentEvents().map(({name}) => name)).toEqual(['logging_first_drink']);
    expect(sentNumbers()).toEqual([2]);
  });

  // The switch is the first thing to write its preferences, so until then
  // nothing says that the last account's answer isn't this one's.
  it('counts from that moment for an account that signs in without any', async () => {
    await launchAndClear();
    signInAs(null);
    signInAs(OTHER_USER);
    logNumbered(1);
    setPreferences(true);
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentNumbers()).toEqual([2]);
  });

  // Its length would say how long somebody logged before they agreed.
  it.each([
    ['without an answer', undefined],
    ['after a no', {usage_data_enabled: false}],
  ])('leaves out a session opened %s', async (_, preferences) => {
    await launchWith(preferences);
    LoggingFlow.opened('session', 'live');
    await jest.advanceTimersByTimeAsync(MINUTE);
    setPreferences(true);
    LoggingFlow.drinkAdded(session);
    LoggingFlow.finished('session', 'saved');
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('leaves out a session opened before the app knew there was no yes', async () => {
    launch();
    signInAs(USER);
    hydrate(ONYXKEYS.CONFIG);
    LoggingFlow.opened('session', 'live');
    onyxChanged(ONYXKEYS.PREFERENCES, undefined);
    setPreferences(true);
    LoggingFlow.drinkAdded(session);
    LoggingFlow.finished('session', 'saved');
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('leaves out a session opened under a yes that was taken back', async () => {
    await launchAndClear();
    LoggingFlow.opened('session', 'live');
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    mockFetch.mockClear();
    setPreferences(false);
    await jest.advanceTimersByTimeAsync(MINUTE);
    setPreferences(true);
    LoggingFlow.drinkAdded(session);
    LoggingFlow.finished('session', 'saved');
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('when a batch leaves', () => {
  it('is 10 seconds after the first event waiting', async () => {
    await launchAndClear();
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(6 * SECOND);
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(3 * SECOND);
    expect(mockFetch).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(SECOND);
    expect(sentNumbers()).toEqual([1, 2]);

    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('is at once with 25 waiting', async () => {
    await launchAndClear();
    for (let i = 0; i < 24; i++) {
      logNumbered(i);
    }
    await settle();
    expect(mockFetch).not.toHaveBeenCalled();

    logNumbered(24);
    await settle();
    expect(sentEvents()).toHaveLength(25);
  });

  it('is when the app goes to the background, once it is stored', async () => {
    await launchAndClear();
    logNumbered(1);
    const order: string[] = [];
    mockOnyxSet.mockImplementation((key, value) => {
      order.push(value ? 'stored' : 'cleared');
      onyxChanged(key, value);
      return Promise.resolve();
    });
    mockFetch.mockImplementation(() => {
      order.push('sent');
      return answer(200)();
    });
    moveApp('inactive');
    moveApp('background');
    expect(storedNumbers()).toEqual([1]);

    await settle();
    expect(order).toEqual(['stored', 'sent', 'cleared']);
    expect(stored()).toBeNull();
  });

  it('is without touching storage when all goes well', async () => {
    await launchAndClear();
    logNumbered(1);
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentNumbers()).toEqual([1, 2]);
    expect(mockOnyxSet).not.toHaveBeenCalled();
  });

  it('is in requests of 50 at most, oldest first', async () => {
    mockStorage[KEY] = {
      accountID: USER,
      events: Array.from({length: 120}, (_, index) => storedEvent(index)),
    };
    launchReady();
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(bodies().map(({events}) => events.length)).toEqual([50, 50, 21]);
    expect(sentNumbers().slice(0, 120)).toEqual(
      Array.from({length: 120}, (_, index) => index),
    );
    expect(stored()).toBeNull();
  });
});

describe('an answer', () => {
  it.each([401, 408, 429, 500, 502, 503, 504])(
    'of %i keeps the batch for the next event',
    async status => {
      await launchAndClear();
      mockFetch.mockImplementation(answer(status));
      logNumbered(1);
      await jest.advanceTimersByTimeAsync(10 * SECOND);
      expect(sentNumbers()).toEqual([1]);
      expect(storedNumbers()).toEqual([1]);

      // It isn't tried over and over by itself.
      await jest.advanceTimersByTimeAsync(5 * MINUTE);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      const firstID = sentEvents()[0].id;
      mockFetch.mockClear();
      mockFetch.mockImplementation(answer(200));
      logNumbered(2);
      await jest.advanceTimersByTimeAsync(10 * SECOND);
      expect(sentNumbers()).toEqual([1, 2]);
      // The same id, so that an event that did arrive isn't counted twice.
      expect(sentEvents()[0].id).toBe(firstID);
      expect(stored()).toBeNull();
    },
  );

  it.each([400, 403, 404, 413, 422])('of %i drops it', async status => {
    await launchAndClear();
    mockFetch.mockImplementation(answer(status));
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    mockFetch.mockClear();
    mockFetch.mockImplementation(answer(200));
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentNumbers()).toEqual([2]);
    expect(stored()).toBeUndefined();
  });

  it('of 200 that says the token expired keeps the batch', async () => {
    await launchAndClear();
    mockFetch.mockImplementation(answerExpiredToken);
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(sentNumbers()).toEqual([1]);
    expect(storedNumbers()).toEqual([1]);

    mockFetch.mockImplementation(answer(200));
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(sentNumbers()).toEqual([1, 1, 2]);
    expect(stored()).toBeNull();
  });

  // On a device whose clock is behind, Firebase takes the same token for good.
  it('about an expired token gets a fresh one for the next try only', async () => {
    let current = 'token-old';
    mockGetIdToken.mockImplementation(isForced => {
      current = isForced ? 'token-fresh' : current;
      return Promise.resolve(current);
    });
    await launchAndClear();
    mockGetIdToken.mockClear();
    mockFetch.mockImplementationOnce(answerExpiredToken);
    for (let i = 1; i <= 3; i++) {
      logNumbered(i);
      // eslint-disable-next-line no-await-in-loop -- one batch after another
      await jest.advanceTimersByTimeAsync(10 * SECOND);
    }

    const tokens = mockFetch.mock.calls.map(
      ([, init]) => (init.headers as Record<string, string>).Authorization,
    );
    expect(tokens).toEqual([
      'Bearer token-old',
      'Bearer token-fresh',
      'Bearer token-fresh',
    ]);
    expect(mockGetIdToken.mock.calls.filter(([force]) => force)).toHaveLength(
      1,
    );
  });

  it.each<[string, () => Promise<unknown>]>([
    ['is no JSON', () => Promise.reject(new SyntaxError('<html>'))],
    ['is empty', () => Promise.resolve(null)],
    ['is a text', () => Promise.resolve('ok')],
    ['says 200', () => Promise.resolve({jsonCode: 200})],
  ])('of 200 whose body %s is a yes', async (_, readBody) => {
    await launchAndClear();
    mockFetch.mockImplementation(answer(200, readBody));
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentNumbers()).toEqual([1, 2]);
    expect(stored()).toBeUndefined();
  });

  it('that never comes stops being waited for', async () => {
    await launchAndClear();
    mockFetch.mockImplementation(() => never());
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(mockFetch.mock.calls[0][1].signal?.aborted).toBe(false);

    await jest.advanceTimersByTimeAsync(15 * SECOND);
    expect(mockFetch.mock.calls[0][1].signal?.aborted).toBe(true);
    expect(storedNumbers()).toEqual([1]);

    mockFetch.mockImplementation(answer(200));
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(sentNumbers()).toEqual([1, 1, 2]);
  });

  it.each([
    ['token', () => mockGetIdToken.mockImplementation(() => never())],
    ['environment', () => mockGetEnvironment.mockImplementation(() => never())],
  ])('is not waited for past a %s that never comes', async (_, hang) => {
    await launchAndClear();
    hang();
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(25 * SECOND);
    expect(mockFetch).not.toHaveBeenCalled();

    mockGetIdToken.mockResolvedValue('token-one');
    mockGetEnvironment.mockResolvedValue('production');
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(sentNumbers()).toEqual([1, 2]);
  });
});

describe('offline', () => {
  beforeEach(async () => {
    await launchAndClear();
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
  });

  it('keeps the events until the app comes to the front again', async () => {
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    moveApp('background');
    await settle();
    mockFetch.mockClear();
    mockFetch.mockImplementation(answer(200));
    moveApp('active');
    await settle();

    expect(sentNumbers()).toEqual([1]);
    expect(stored()).toBeNull();
  });

  it('writes to storage once per attempt, not per event', async () => {
    for (let i = 0; i < 20; i++) {
      logNumbered(i);
    }
    expect(mockOnyxSet).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(mockOnyxSet).toHaveBeenCalledTimes(1);

    // Nothing new, so going to the background has nothing to write either.
    moveApp('background');
    await settle();
    expect(mockOnyxSet).toHaveBeenCalledTimes(1);
  });

  it('waits out the delay between attempts however much is waiting', async () => {
    for (let i = 0; i < 25; i++) {
      logNumbered(i);
    }
    await settle();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    logNumbered(25);
    logNumbered(26);
    await settle();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('stores a list of its own, not the one still being added to', async () => {
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    const first = stored()?.events;
    logNumbered(2);
    expect(first).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(stored()?.events).not.toBe(first);
    expect(storedNumbers()).toEqual([1, 2]);
  });

  it('holds 200 events and lets go of the oldest', async () => {
    for (let i = 0; i < 230; i++) {
      logNumbered(i);
    }
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    moveApp('background');
    await settle();

    expect(storedNumbers()).toHaveLength(200);
    expect(storedNumbers()?.[0]).toBe(30);
    expect(storedNumbers()?.[199]).toBe(229);
  });

  // An experiment can't be read without them, and there's one in a run.
  it('lets go of everything else before an exposure', async () => {
    logNumbered(0);
    reportExposure(USER, 'SESSION_FEED', 'feed_1', 'control');
    for (let i = 1; i < 230; i++) {
      logNumbered(i);
    }
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    moveApp('background');
    await settle();

    expect(stored()?.events).toHaveLength(200);
    expect(stored()?.events[0]).toMatchObject({
      name: 'experiment_exposed',
      props: {experiment: 'feed_1'},
    });
    expect(storedNumbers()?.slice(1, 3)).toEqual([31, 32]);
    expect(storedNumbers()?.at(-1)).toBe(229);
  });

  it('sends them in the next run of the app', async () => {
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    const id = stored()?.events[0].id;
    mockFetch.mockClear();
    mockFetch.mockImplementation(answer(200));
    jest.clearAllTimers();
    jest.setSystemTime(START + 60 * MINUTE);
    launchReady();
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentEvents()[0]).toEqual({
      id,
      name: 'logging_first_drink',
      age_ms: 60 * MINUTE,
      props: {mode: 'live', seconds: 1},
    });
    expect(stored()).toBeNull();
  });
});

describe('what an earlier run left', () => {
  it.each([
    ['a string', 'events'],
    ['a number', 7],
    ['a list', [storedEvent(1)]],
    ['an empty object', {}],
    ['no list of events', {accountID: USER, events: {a: storedEvent(1)}}],
    ['nothing but junk', {accountID: USER, events: [null, 7, 'x', {}, []]}],
    ['a bad id', {accountID: USER, events: [storedEvent(1, {id: 'a b'})]}],
    ['a bad time', {accountID: USER, events: [storedEvent(1, {at: 'now'})]}],
    [
      'an unknown event',
      {accountID: USER, events: [storedEvent(1, {name: 'drank_beer'})]},
    ],
    [
      'a property off the list',
      {accountID: USER, events: [storedEvent(1, {props: {mode: 'at home'}})]},
    ],
  ])('is cleared and never sent when it is %s', async (_, value) => {
    mockStorage[KEY] = value;
    launchReady();
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentEvents().map(({name}) => name)).toEqual(['app_opened']);
    expect(stored()).toBeNull();
  });

  it('is sent as far as it is good', async () => {
    mockStorage[KEY] = {
      accountID: USER,
      events: [
        storedEvent(1),
        null,
        storedEvent(2, {props: {mode: 'live', seconds: 2, note: 'secret'}}),
      ],
    };
    launchReady();
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentNumbers().slice(0, 2)).toEqual([1, 2]);
    expect(JSON.stringify(bodies())).not.toContain('secret');
  });

  it.each([
    ['belongs to somebody else', OTHER_USER, true],
    ['is no longer wanted', USER, false],
  ])('is cleared and never sent when it %s', async (_, owner, setting) => {
    mockStorage[KEY] = {accountID: owner, events: [storedEvent(1)]};
    mockStorage[ONYXKEYS.PREFERENCES] = {usage_data_enabled: setting};
    launchReady();
    expect(stored()).toBeNull();
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(sentNumbers()).not.toContain(1);
  });
});

describe('throwing away what waits', () => {
  it.each([
    ['signing out', () => signInAs(null)],
    ['switching the setting off', () => setPreferences(false)],
    ['the kill switch', () => setConfig({PRODUCT_EVENTS: false})],
  ])('is what %s does', async (_, stop) => {
    await launchAndClear();
    mockFetch.mockImplementation(answer(500));
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    logNumbered(2);
    expect(storedNumbers()).toEqual([1]);
    mockFetch.mockClear();

    stop();
    expect(stored()).toBeNull();
    logNumbered(3);
    moveApp('background');
    moveApp('active');
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(stored()).toBeNull();
  });

  it('stops a request under way, and its answer changes nothing', async () => {
    await launchAndClear();
    let respond: (value: unknown) => void = () => {};
    mockFetch.mockImplementation(
      () =>
        new Promise(resolve => {
          respond = resolve;
        }),
    );
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    signInAs(null);
    expect(mockFetch.mock.calls[0][1].signal?.aborted).toBe(true);
    mockOnyxSet.mockClear();
    respond({ok: false, status: 500});
    await settle();

    expect(mockOnyxSet).not.toHaveBeenCalled();
  });
});

describe('an answer to a request that was given up', () => {
  /** A server that answers each request when the test says so. */
  function holdAnswers(): Array<(status: number) => void> {
    const answers: Array<(status: number) => void> = [];
    mockFetch.mockImplementation(
      () =>
        new Promise(resolve => {
          answers.push(status =>
            resolve({ok: status >= 200 && status < 300, status}),
          );
        }),
    );
    return answers;
  }

  // The first request is still open when what it carried is thrown away, and a
  // second one starts for what came after. The first one's answer must not make
  // the second look finished, or its events would leave twice.
  it.each([
    [200, 'the next account', () => signInAs(OTHER_USER)],
    [500, 'the next account', () => signInAs(OTHER_USER)],
    [200, 'a new yes', () => setPreferences(false)],
    [500, 'a new yes', () => setPreferences(false)],
  ])('(%i) leaves the request of %s alone', async (status, _, interrupt) => {
    await launchAndClear();
    const answers = holdAnswers();
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    interrupt();
    setPreferences(true);
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(sentNumbers()).toEqual([1, 2]);
    mockOnyxSet.mockClear();

    answers[0](status);
    await settle();
    expect(mockOnyxSet).not.toHaveBeenCalled();
    for (let i = 0; i < 25; i++) {
      logNumbered(100 + i);
    }
    await settle();
    expect(mockFetch).toHaveBeenCalledTimes(2);

    answers[1](200);
    await settle();
    expect(sentNumbers().filter(number => number === 2)).toHaveLength(1);
    expect(sentNumbers()).toHaveLength(2 + 25);
  });
});

describe('on web', () => {
  it('is where storing is off, and nowhere else', () => {
    const load = (file: string) =>
      jest.requireActual<{default: boolean}>(
        `@libs/ProductEvents/canStoreEvents/${file}`,
      ).default;
    expect(load('index.ts')).toBe(false);
    expect(load('index.native.ts')).toBe(true);
  });

  beforeEach(() => {
    mockCanStoreEvents = false;
  });

  it('nothing is ever stored, whatever happens to the events', async () => {
    await launchAndClear();
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    moveApp('background');
    await settle();
    setPreferences(false);
    setPreferences(true);
    signInAs(null);

    expect(mockFetch).toHaveBeenCalled();
    expect(mockOnyxSet).not.toHaveBeenCalled();
    expect(stored()).toBeUndefined();
  });

  it('a tab leaves alone what it finds in the storage it shares', async () => {
    const found = {accountID: USER, events: [storedEvent(1)]};
    mockStorage[KEY] = found;
    launchReady();
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    moveApp('background');
    await settle();

    expect(mockOnyxListeners[KEY]).toBeUndefined();
    expect(sentNumbers()).toEqual([undefined, 2]);
    expect(stored()).toBe(found);
  });

  it('what waits leaves when the page is hidden, and outlives it', async () => {
    await launchAndClear();
    logNumbered(1);
    moveApp('background');
    await settle();

    expect(sentNumbers()).toEqual([1]);
    expect(mockFetch.mock.calls[0][1].keepalive).toBe(true);
  });

  it('a batch that fails is tried again from memory', async () => {
    await launchAndClear();
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    logNumbered(1);
    moveApp('background');
    await settle();
    moveApp('active');
    await settle();

    expect(sentNumbers()).toEqual([1, 1]);
  });
});

describe('another account', () => {
  it('never sends what the one before it did', async () => {
    await launchAndClear();
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    mockFetch.mockClear();
    mockFetch.mockImplementation(answer(200));

    signInAs(null);
    onyxChanged(ONYXKEYS.PREFERENCES, undefined);
    mockGetIdToken.mockResolvedValue('token-two');
    signInAs(OTHER_USER);
    setPreferences(true);
    logNumbered(2);
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(sentNumbers()).toEqual([2]);
    expect(mockFetch.mock.calls[0][1].headers).toEqual(
      expect.objectContaining({Authorization: 'Bearer token-two'}),
    );
  });

  it('never gets a batch whose token was still on its way', async () => {
    await launchAndClear();
    let giveToken: (token: string) => void = () => {};
    mockGetIdToken.mockImplementation(
      () =>
        new Promise(resolve => {
          giveToken = resolve;
        }),
    );
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    signInAs(OTHER_USER);
    giveToken('token-one');
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('is not sent for while Firebase already has the next user', async () => {
    await launchAndClear();
    logNumbered(1);
    // Firebase changes `currentUser` a moment before it tells its listeners.
    mockCurrentUser = {uid: OTHER_USER, getIdToken: mockGetIdToken};
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('does not inherit a yes', async () => {
    await launchAndClear();
    signInAs(null);
    // The next user is in before the last one's preferences are cleared.
    signInAs(OTHER_USER);
    logNumbered(1);
    moveApp('background');
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockOnyxSet).not.toHaveBeenCalled();

    setPreferences(undefined);
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('does not inherit one across a restart either', async () => {
    // The app was closed between the sign-out and the clearing of the store.
    launch();
    hydrate(ONYXKEYS.PREFERENCES);
    signInAs(null);
    hydrate(ONYXKEYS.CONFIG);
    signInAs(OTHER_USER);
    logNumbered(1);
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('trouble', () => {
  it.each([
    [
      'storage throws',
      () =>
        mockOnyxSet.mockImplementation(() => {
          throw new Error('disk full');
        }),
    ],
    [
      'storage rejects',
      () => mockOnyxSet.mockRejectedValue(new Error('disk full')),
    ],
    [
      'fetch throws',
      () =>
        mockFetch.mockImplementation(() => {
          throw new Error('no network stack');
        }),
    ],
    [
      'the token is refused',
      () => mockGetIdToken.mockRejectedValue(new Error('auth/expired')),
    ],
    [
      'the environment is unknown',
      () => mockGetEnvironment.mockRejectedValue(new Error('no answer')),
    ],
  ])('stays in here when %s', async (_, breakIt) => {
    await launchAndClear();
    breakIt();
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(() => {
      for (let i = 0; i < 30; i++) {
        logNumbered(i);
      }
      moveApp('background');
      moveApp('active');
    }).not.toThrow();
    await jest.advanceTimersByTimeAsync(MINUTE);

    // And it works again once the trouble is over.
    mockOnyxSet.mockResolvedValue(undefined);
    mockFetch.mockReset().mockImplementation(answer(200));
    mockGetIdToken.mockResolvedValue('token-one');
    mockGetEnvironment.mockResolvedValue('production');
    logNumbered(99);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(sentNumbers()).toContain(99);
  });
});

describe('app_opened', () => {
  const starts = () =>
    sentEvents()
      .filter(({name}) => name === 'app_opened')
      .map(({props}) => props.start);

  it('is cold once per run', async () => {
    launchReady();
    moveApp('inactive');
    moveApp('active');
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(starts()).toEqual(['cold']);
  });

  it('waits for an app that was started in the background', async () => {
    mockAppState.currentState = 'background';
    launchReady();
    await jest.advanceTimersByTimeAsync(60 * MINUTE);
    expect(mockFetch).not.toHaveBeenCalled();

    moveApp('active');
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(starts()).toEqual(['cold']);
  });

  it('is a resume from 30 minutes in the background on', async () => {
    await launchAndClear();
    moveApp('background');
    await jest.advanceTimersByTimeAsync(30 * MINUTE - 1);
    moveApp('active');
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(starts()).toEqual([]);

    moveApp('background');
    await jest.advanceTimersByTimeAsync(30 * MINUTE);
    moveApp('inactive');
    moveApp('active');
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(starts()).toEqual(['resume']);
  });
});

type Navigation = Parameters<typeof ProductEventsModule.handleNavigation>[0];

/** The navigation with a tab open and, over it, a screen of a session. */
function navigation(tab: string, sessionId?: string): Navigation {
  const tabs = [
    SCREENS.HOME,
    SCREENS.SOCIAL.ROOT,
    SCREENS.STATISTICS.ROOT,
    SCREENS.SETTINGS.ROOT,
  ];
  const routes: unknown[] = [
    {
      name: NAVIGATORS.BOTTOM_TAB_NAVIGATOR,
      state: {
        index: tabs.findIndex(name => name === tab),
        routes: tabs.map(name => ({name})),
      },
    },
  ];
  if (sessionId) {
    routes.push({
      name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
      state: {
        index: 0,
        routes: [
          {
            name: SCREENS.RIGHT_MODAL.DRINKING_SESSION,
            state: {
              index: 0,
              routes: [
                {name: SCREENS.DRINKING_SESSION.EDIT, params: {sessionId}},
              ],
            },
          },
        ],
      },
    });
  }
  return {index: routes.length - 1, routes} as unknown as Navigation;
}

describe('tab_viewed', () => {
  const tabs = () =>
    sentEvents()
      .filter(({name}) => name === 'tab_viewed')
      .map(({props}) => props.tab);

  it('counts the first tab and every change', async () => {
    launchReady();
    [
      SCREENS.HOME,
      SCREENS.HOME,
      SCREENS.SOCIAL.ROOT,
      SCREENS.STATISTICS.ROOT,
      SCREENS.SETTINGS.ROOT,
      SCREENS.HOME,
    ].forEach(tab => ProductEvents.handleNavigation(navigation(tab)));
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(tabs()).toEqual([
      'home',
      'friends',
      'statistics',
      'settings',
      'home',
    ]);
  });

  it('does not count a tab under a modal, or the same one after it', async () => {
    launchReady();
    ProductEvents.handleNavigation(navigation(SCREENS.HOME, 'session'));
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(tabs()).toEqual([]);

    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    ProductEvents.handleNavigation(navigation(SCREENS.HOME, 'session'));
    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(tabs()).toEqual(['home']);
  });

  it('starts afresh for the next account', async () => {
    launchReady();
    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    signInAs(null);
    signInAs(OTHER_USER);
    setPreferences(true);
    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(tabs()).toEqual(['home', 'home']);
  });

  it('survives a navigation without tabs', () => {
    launchReady();
    expect(() => {
      ProductEvents.handleNavigation(undefined);
      ProductEvents.handleNavigation({} as Navigation);
      ProductEvents.handleNavigation({index: 0, routes: []} as never);
      ProductEvents.handleNavigation({
        index: 0,
        routes: [{name: NAVIGATORS.BOTTOM_TAB_NAVIGATOR}],
      } as never);
    }).not.toThrow();
  });
});

describe('experiment_exposed', () => {
  const report = (uid = USER, experiment = 'feed_1') =>
    reportExposure(uid, 'SESSION_FEED', experiment, 'treatment');
  const exposures = () =>
    sentEvents().filter(({name}) => name === 'experiment_exposed');

  it('is counted once per run and experiment', async () => {
    launchReady();
    report();
    report();
    report(USER, 'feed_2');
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    report();
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(exposures().map(({props}) => props)).toEqual([
      {flag: 'SESSION_FEED', experiment: 'feed_1', group: 'treatment'},
      {flag: 'SESSION_FEED', experiment: 'feed_2', group: 'treatment'},
    ]);
  });

  it('is counted later when the setting is switched on later', async () => {
    await launchAndClear();
    setPreferences(false);
    report();
    setPreferences(true);
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(exposures()).toHaveLength(0);

    report();
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    expect(exposures()).toHaveLength(1);
  });

  it('is not used up before the answers are in', async () => {
    launch();
    signInAs(USER);
    report();
    hydrate(ONYXKEYS.CONFIG);
    report();
    onyxChanged(ONYXKEYS.PREFERENCES, undefined);
    report();
    setPreferences(true);
    report();
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(exposures()).toHaveLength(1);
  });

  it('is counted again when it was thrown away before it was sent', async () => {
    await launchAndClear();
    report();
    setPreferences(false);
    setPreferences(true);
    report();
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(exposures()).toHaveLength(1);
  });

  it.each([
    ['the token', () => mockGetIdToken.mockImplementationOnce(() => never())],
    [
      'the environment',
      () => mockGetEnvironment.mockImplementationOnce(() => never()),
    ],
  ])(
    'is counted again when it was thrown away while waiting for %s',
    async (_, hang) => {
      await launchAndClear();
      hang();
      report();
      await jest.advanceTimersByTimeAsync(11 * SECOND);
      setPreferences(false);
      setPreferences(true);
      report();
      await jest.advanceTimersByTimeAsync(10 * SECOND);

      expect(exposures()).toHaveLength(1);
    },
  );

  // The server may have it, whatever its answer was or would have been.
  it.each([
    ['taken', answer(200)],
    ['refused', answer(500)],
    ['never answered', () => never()],
  ])('is not counted again once it was sent and %s', async (_, respond) => {
    await launchAndClear();
    mockFetch.mockImplementation(respond);
    report();
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    setPreferences(false);
    setPreferences(true);
    mockFetch.mockImplementation(answer(200));
    report();
    await jest.advanceTimersByTimeAsync(MINUTE);

    expect(exposures()).toHaveLength(1);
  });

  it('tells the screens when events start and stop being collected', () => {
    launch();
    const heard: boolean[] = [];
    const stop = EventBuffer.subscribe(() => heard.push(EventBuffer.isOn()));
    signInAs(USER);
    hydrate(ONYXKEYS.CONFIG);
    onyxChanged(ONYXKEYS.PREFERENCES, undefined);
    expect(heard).not.toContain(true);

    setPreferences(true);
    expect(heard.at(-1)).toBe(true);
    setPreferences(false);
    expect(heard.at(-1)).toBe(false);
    stop();
    heard.length = 0;
    setPreferences(true);
    expect(heard).toEqual([]);
  });
});

describe('the way through logging', () => {
  const session: DrinkingSession = {
    id: 'session',
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    type: 'live',
  };
  const beer = {key: 'beer', count: 1, ts: START} as SessionEntries[string];
  const loggingEvents = () =>
    sentEvents()
      .filter(({name}) => name.startsWith('logging_'))
      .map(({name, props}) => [name, props]);

  beforeEach(async () => {
    await launchAndClear();
  });

  it('is timed from opening', async () => {
    LoggingFlow.opened('session', 'live');
    await jest.advanceTimersByTimeAsync(7 * SECOND);
    LoggingFlow.entriesChanged(session, {a: beer});
    await jest.advanceTimersByTimeAsync(53 * SECOND);
    LoggingFlow.finished('session', 'saved');
    // An old session that is saved again, this one included, isn't logging.
    LoggingFlow.finished('session', 'saved');
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents()).toEqual([
      ['logging_opened', {mode: 'live'}],
      ['logging_first_drink', {mode: 'live', seconds: 7}],
      ['logging_finished', {mode: 'live', outcome: 'saved', seconds: 60}],
    ]);
  });

  it('has one first drink, whatever is undone, edited or added again', async () => {
    LoggingFlow.opened('session', 'live');
    LoggingFlow.entriesChanged(session, {a: beer});
    const withBeer = {...session, entries: {a: beer}};
    LoggingFlow.entriesChanged(withBeer, {a: {...beer, count: 3}});
    LoggingFlow.entriesChanged(withBeer, {a: {...beer, deleted: true}});
    // Undo logs the drink again under a new id.
    LoggingFlow.entriesChanged(
      {...session, entries: {a: {...beer, deleted: true}}},
      {b: beer},
    );
    // A legacy session loses the key instead, and is empty again.
    LoggingFlow.drinkAdded({...session, drinks: {}});
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(
      loggingEvents().filter(([name]) => name === 'logging_first_drink'),
    ).toHaveLength(1);
  });

  it('has none when the watch was first', async () => {
    LoggingFlow.opened('session', 'live');
    const fromWatch = {...session, entries: {w: beer}};
    LoggingFlow.entriesChanged(fromWatch, {w: {...beer, count: 2}});
    LoggingFlow.entriesChanged(fromWatch, {a: beer});
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents()).toEqual([['logging_opened', {mode: 'live'}]]);
  });

  it('counts a legacy drink the same way', async () => {
    LoggingFlow.opened('session', 'past');
    LoggingFlow.drinkAdded(session);
    LoggingFlow.drinkAdded({...session, drinks: {[START]: {beer: 1}}});
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents()).toEqual([
      ['logging_opened', {mode: 'past'}],
      ['logging_first_drink', {mode: 'past', seconds: 0}],
    ]);
  });

  it('is not followed for a session opened some other time', async () => {
    LoggingFlow.entriesChanged(session, {a: beer});
    LoggingFlow.drinkAdded(session);
    LoggingFlow.finished('session', 'discarded');
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents()).toEqual([]);
  });

  it('stays inside the ranges the events allow', async () => {
    LoggingFlow.opened('session', 'live');
    jest.setSystemTime(START + 2 * 60 * MINUTE);
    LoggingFlow.entriesChanged(session, {a: beer});
    jest.setSystemTime(START + 49 * 60 * MINUTE);
    LoggingFlow.finished('session', 'saved');
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents().slice(1)).toEqual([
      ['logging_first_drink', {mode: 'live', seconds: 3600}],
      ['logging_finished', {mode: 'live', outcome: 'saved', seconds: 86400}],
    ]);
  });

  it('is given up when a past session is left without saving', async () => {
    LoggingFlow.opened('session', 'past');
    // Between opening it and its first screen, the navigation still shows Home.
    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    ProductEvents.handleNavigation(navigation(SCREENS.HOME, 'session'));
    await jest.advanceTimersByTimeAsync(5 * SECOND);
    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents()).toEqual([
      ['logging_opened', {mode: 'past'}],
      ['logging_finished', {mode: 'past', outcome: 'discarded', seconds: 5}],
    ]);
  });

  it('is not given up by leaving after a save, or a live session', async () => {
    LoggingFlow.opened('draft', 'past');
    ProductEvents.handleNavigation(navigation(SCREENS.HOME, 'draft'));
    LoggingFlow.finished('draft', 'saved');
    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    LoggingFlow.opened('session', 'live');
    ProductEvents.handleNavigation(navigation(SCREENS.HOME, 'session'));
    ProductEvents.handleNavigation(navigation(SCREENS.HOME));
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents().map(([name]) => name)).toEqual([
      'logging_opened',
      'logging_finished',
      'logging_opened',
    ]);
  });

  it('is given up when another draft takes its place', async () => {
    LoggingFlow.opened('draft', 'past');
    LoggingFlow.opened('session', 'past');
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents().map(([name]) => name)).toEqual([
      'logging_opened',
      'logging_finished',
      'logging_opened',
    ]);
  });

  it('is not finished by the next account', async () => {
    LoggingFlow.opened('session', 'live');
    await jest.advanceTimersByTimeAsync(10 * SECOND);
    mockFetch.mockClear();
    signInAs(null);
    signInAs(OTHER_USER);
    setPreferences(true);
    LoggingFlow.entriesChanged(session, {a: beer});
    LoggingFlow.finished('session', 'saved');
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents()).toEqual([]);
  });

  it('is not half counted when the setting comes on in the middle', async () => {
    setPreferences(false);
    LoggingFlow.opened('session', 'live');
    setPreferences(true);
    LoggingFlow.entriesChanged(session, {a: beer});
    LoggingFlow.finished('session', 'saved');
    await jest.advanceTimersByTimeAsync(10 * SECOND);

    expect(loggingEvents()).toEqual([]);
  });

  it('survives anything it is handed', () => {
    LoggingFlow.opened('session', 'live');
    expect(() => {
      LoggingFlow.entriesChanged(session, {a: null} as never);
      LoggingFlow.entriesChanged(undefined as never, undefined as never);
      LoggingFlow.drinkAdded(undefined as never);
      LoggingFlow.finished(undefined as never, 'saved');
    }).not.toThrow();
  });
});
