/**
 * Tests for the phone-side watch credential bridge wiring
 * (src/libs/WatchBridge/index.ios.ts; jest-expo resolves the .ios fork).
 * react-native and the heavy transitive imports are mocked so the real payload
 * assembly, dedupe, and signed-out paths run against a mock native module.
 */
import type {DrinkingSession} from '@src/types/onyx';

const mockUpdateCredential = jest.fn();
const mockClearCredential = jest.fn();
const mockMarkSignOut = jest.fn();
const mockCancelSignOut = jest.fn();
const mockGetWatchState = jest.fn();
const mockListenToWatch = jest.fn();

jest.mock('react-native', () => ({
  NativeModules: {
    WatchBridge: {
      updateCredential: mockUpdateCredential,
      clearCredential: mockClearCredential,
      markSignOut: mockMarkSignOut,
      cancelSignOut: mockCancelSignOut,
      getWatchState: mockGetWatchState,
    },
  },
  NativeEventEmitter: class {
    addListener = mockListenToWatch;
  },
}));

// Without `__esModule` in the factory, babel's CJS interop hands default
// imports the whole mock object, which is exactly the shape these need.
jest.mock('react-native-onyx', () => ({connect: jest.fn()}));

jest.mock('@src/CONST', () => ({
  DRINKS: {
    KEYS: {
      SMALL_BEER: 'small_beer',
      BEER: 'beer',
      COCKTAIL: 'cocktail',
      OTHER: 'other',
      STRONG_SHOT: 'strong_shot',
      WEAK_SHOT: 'weak_shot',
      WINE: 'wine',
    },
  },
  SESSION: {
    TYPES: {LIVE: 'live', EDIT: 'edit'},
    SCHEMA_VERSION: 2,
    ENTRY_SOURCE: {PHONE: 'phone'},
  },
  JSON_CODE: {NOT_AUTHENTICATED: 407},
}));

jest.mock('@libs/DrinkingSessionUtils', () => ({
  getSessionTimezone: (session?: DrinkingSession) => session?.timezone ?? 'UTC',
}));

/** Until the environment is known, the root is another server's. */
let mockIsEnvironmentKnown = false;
jest.mock('@libs/ApiUtils', () => ({
  getKirokuApiEnv: jest.fn(() => 'dev'),
  getKirokuApiRoot: () =>
    mockIsEnvironmentKnown ? 'https://api.test' : 'https://default.test',
}));

jest.mock('@libs/Environment/Environment', () => ({
  getEnvironment: () =>
    Promise.resolve().then(() => {
      mockIsEnvironmentKnown = true;
      return 'development';
    }),
}));

const mockFlags = {standalone: false, hasConfig: true};
const mockSubscribeToFlags = jest.fn();
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) =>
    flag === 'WATCH_STANDALONE' && mockFlags.standalone,
  hasConfig: () => mockFlags.hasConfig,
  subscribe: mockSubscribeToFlags,
}));

jest.mock('@libs/AppStateMonitor', () => ({
  addBecameActiveListener: jest.fn(),
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: jest.fn(),
}));

const mockLog = jest.fn();
jest.mock('@libs/Log', () => ({hmmm: mockLog, warn: mockLog}));

jest.mock('@userActions/Device', () => ({
  getDeviceID: () => Promise.resolve('phone-1'),
}));

const {getFirebaseAuth} = jest.requireMock<{getFirebaseAuth: jest.Mock}>(
  '@libs/Firebase/FirebaseApp',
);
const {addBecameActiveListener} = jest.requireMock<{
  addBecameActiveListener: jest.Mock;
}>('@libs/AppStateMonitor');
const {connect: connectToOnyx} = jest.requireMock<{connect: jest.Mock}>(
  'react-native-onyx',
);

const EXPIRATION_TIME = '2026-07-08T12:00:00.000Z';
const EXPIRATION_MS = 1783512000000;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type MockUser = {
  uid: string;
  getIdToken: () => Promise<string>;
  getIdTokenResult: jest.Mock;
};

/** Firebase Auth as the bridge sees it. */
type MockAuth = {
  currentUser: MockUser | null;
  authStateReady: () => Promise<void>;
  onIdTokenChanged: jest.Mock;
};

type WatchBridgeJsModule = {
  default: {
    init: () => void;
    markSignOut: () => Promise<void>;
    cancelSignOut: () => void;
    resumeLogin: () => void;
    unlink: () => Promise<void>;
  };
  pushCredentialToWatch: () => Promise<void>;
  serializeOngoingSession: (
    session: DrinkingSession | undefined,
  ) => string | undefined;
};

function makeUser(uid = 'uid-42'): MockUser {
  return {
    uid,
    getIdToken: () => Promise.resolve('id-token'),
    getIdTokenResult: jest.fn().mockResolvedValue({
      token: 'id-token',
      expirationTime: EXPIRATION_TIME,
    }),
  };
}

/** Firebase with its stored user loaded, unless `authStateReady` says else. */
function mockAuth(
  currentUser: MockUser | null,
  authStateReady = () => Promise.resolve(),
): MockAuth {
  const auth = {currentUser, authStateReady, onIdTokenChanged: jest.fn()};
  getFirebaseAuth.mockReturnValue(auth);
  return auth;
}

/** A promise that settles when the test says so. */
function defer<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return {promise, resolve, reject};
}

/** Let chained promise callbacks run. */
const flushPromises = () =>
  new Promise(resolve => {
    setImmediate(resolve);
  });

/** Calls what the bridge handed to `subscribe` as argument `position`. */
function trigger(
  subscribe: jest.Mock,
  position: number,
  argument?: unknown,
): void {
  const [handedOver] = subscribe.mock.calls as unknown[][];
  const callback = handedOver[position] as (value?: unknown) => void;
  callback(argument);
}

/** Onyx says which session is live, if any. */
function reportSession(session?: DrinkingSession): void {
  const [{callback}] = connectToOnyx.mock.calls.at(-1) as [
    {callback: (value?: DrinkingSession) => void},
  ];
  callback(session);
}

/** Everything handed to the native module, oldest first. */
function sentPayloads(): Array<Record<string, unknown>> {
  return mockUpdateCredential.mock.calls.map(
    ([payload]) => payload as Record<string, unknown>,
  );
}

/** What the server says: a body, and a status when it isn't 200. */
type ServerAnswer = {
  status?: number;
  jsonCode?: number;
  linkCode?: string;
  expiresAt?: number;
};

const requestLinkCode = jest.fn<Promise<ServerAnswer>, [RequestInit]>();
const requestUnlink = jest.fn<Promise<ServerAnswer>, [RequestInit]>();
const requestedUrls: string[] = [];

/** `fetch`, with a mock of its own for each of the two routes. */
async function fakeFetch(url: string, init: RequestInit) {
  requestedUrls.push(url);
  const route = new Map([
    ['https://api.test/v1/watch/link-code', requestLinkCode],
    ['https://api.test/v1/watch/unlink', requestUnlink],
  ]).get(url);
  if (!route) {
    throw new Error(`Unexpected request to ${url}`);
  }
  const {status = 200, ...body} = await route(init);
  return {ok: status === 200, status, json: () => Promise.resolve(body)};
}

function linkCodeAnswer(code: string, validForMs = 30 * DAY_MS) {
  return {
    jsonCode: 200,
    onyxData: [],
    linkCode: code,
    expiresAt: Date.now() + validForMs,
  };
}

/** The request both routes get. */
const SENT_BY_PHONE = {
  method: 'post',
  headers: {
    Authorization: 'Bearer id-token',
    // eslint-disable-next-line @typescript-eslint/naming-convention
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({deviceID: 'phone-1'}),
};

describe('WatchBridge', () => {
  let WatchBridge: WatchBridgeJsModule['default'];
  let pushCredentialToWatch: WatchBridgeJsModule['pushCredentialToWatch'];
  let serializeOngoingSession: WatchBridgeJsModule['serializeOngoingSession'];

  /** Fresh module instance, as after a launch, so the dedupe state resets. */
  function loadModule() {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const watchBridge = require<WatchBridgeJsModule>('@libs/WatchBridge');
      WatchBridge = watchBridge.default;
      pushCredentialToWatch = watchBridge.pushCredentialToWatch;
      serializeOngoingSession = watchBridge.serializeOngoingSession;
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockFlags.standalone = false;
    mockFlags.hasConfig = true;
    mockIsEnvironmentKnown = false;
    requestedUrls.length = 0;
    mockMarkSignOut.mockReset().mockResolvedValue(undefined);
    mockGetWatchState.mockResolvedValue({isWatchAppInstalled: true});
    requestLinkCode.mockReset().mockResolvedValue(linkCodeAnswer('code-1'));
    requestUnlink.mockReset().mockResolvedValue({jsonCode: 200});
    global.fetch = fakeFetch as unknown as typeof fetch;
    loadModule();
  });

  const DRINK_TS = 1700000001000;
  const liveSession: DrinkingSession = {
    id: '-Abc123',
    start_time: 1700000000000,
    end_time: 1700000005000,
    timezone: 'Europe/Prague',
    type: 'live',
    ongoing: true,
    drinks: {
      [DRINK_TS]: {beer: 2, wine: {count: 1, volume_ml: 150}},
    },
    drinksTimeParts: {[DRINK_TS]: {year: 2023, month: 11, day: 14}},
  } as unknown as DrinkingSession;

  describe('serializeOngoingSession', () => {
    it('returns undefined when there is no live session to mirror', () => {
      expect(serializeOngoingSession(undefined)).toBeUndefined();
      expect(
        serializeOngoingSession({...liveSession, ongoing: false}),
      ).toBeUndefined();
      expect(
        serializeOngoingSession({...liveSession, id: undefined}),
      ).toBeUndefined();
    });

    it('whitelists wire fields and collapses drink entries to counts', () => {
      const json = serializeOngoingSession(liveSession);
      expect(json).toBeDefined();
      const parsed = JSON.parse(json ?? '') as Record<string, unknown>;
      expect(parsed).toEqual({
        id: '-Abc123',
        start_time: 1700000000000,
        end_time: 1700000005000,
        blackout: false,
        note: '',
        timezone: 'Europe/Prague',
        type: 'live',
        ongoing: true,
        // The object-form wine entry is collapsed to its count; the JS-only
        // drinksTimeParts field must not survive serialization.
        drinks: {[DRINK_TS]: {beer: 2, wine: 1}},
      });
    });

    it('omits drinks entirely when every entry is zero', () => {
      const session = {
        ...liveSession,
        drinks: {[DRINK_TS]: {beer: 0}},
      } as DrinkingSession;
      const parsed = JSON.parse(
        serializeOngoingSession(session) ?? '',
      ) as Record<string, unknown>;
      expect(parsed.drinks).toBeUndefined();
    });

    it('passes a v2 session through with its schema, name, visibility and entries', () => {
      const entries = {
        entryA: {
          ts: DRINK_TS,
          key: 'beer',
          count: 2,
          source: 'phone',
          author_uid: 'uid-42',
          target_uid: 'uid-42',
          created_at: DRINK_TS,
        },
        entryB: {
          ts: DRINK_TS,
          key: 'wine',
          count: 1,
          source: 'phone',
          author_uid: 'uid-42',
          target_uid: 'uid-42',
          created_at: DRINK_TS,
          deleted: true,
        },
      };
      const v2Session = {
        id: '-V2abc',
        schema_version: 2,
        name: 'Friday evening',
        visibility: 'friends',
        start_time: 1700000000000,
        end_time: 1700000005000,
        timezone: 'Europe/Prague',
        type: 'live',
        ongoing: true,
        entries,
        drinksTimeParts: {tz: 'Europe/Prague', byTs: {}},
      } as unknown as DrinkingSession;
      const parsed = JSON.parse(
        serializeOngoingSession(v2Session) ?? '',
      ) as Record<string, unknown>;
      expect(parsed).toEqual({
        id: '-V2abc',
        start_time: 1700000000000,
        end_time: 1700000005000,
        blackout: false,
        note: '',
        timezone: 'Europe/Prague',
        type: 'live',
        ongoing: true,
        schema_version: 2,
        name: 'Friday evening',
        visibility: 'friends',
        // Tombstones travel too: the watch writes the whole session back and
        // an entry key is never removed.
        entries,
      });
      expect(parsed.drinks).toBeUndefined();
    });

    it('fills the fields the watch Codable model requires', () => {
      const minimal = {
        id: '-Min1',
        start_time: 1700000000000,
        ongoing: true,
      } as DrinkingSession;
      const parsed = JSON.parse(
        serializeOngoingSession(minimal) ?? '',
      ) as Record<string, unknown>;
      expect(parsed.end_time).toBe(1700000000000);
      expect(parsed.blackout).toBe(false);
      expect(parsed.note).toBe('');
      expect(parsed.timezone).toBe('UTC');
      expect(parsed.type).toBe('live');
    });
  });

  describe('pushCredentialToWatch', () => {
    it('pushes the credential with expiresAt converted to epoch ms', async () => {
      mockAuth(makeUser());
      await pushCredentialToWatch();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
      expect(mockUpdateCredential).toHaveBeenCalledWith({
        idToken: 'id-token',
        uid: 'uid-42',
        expiresAt: EXPIRATION_MS,
        apiEnv: 'dev',
        sessionsV2Schema: false,
        standalone: false,
      });
      expect(new Date(EXPIRATION_TIME).getTime()).toBe(EXPIRATION_MS);
    });

    it('dedupes identical payloads', async () => {
      mockAuth(makeUser());
      await pushCredentialToWatch();
      await pushCredentialToWatch();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
    });

    it('clears the credential once when signed out', async () => {
      mockAuth(null);
      await pushCredentialToWatch();
      await pushCredentialToWatch();
      expect(mockClearCredential).toHaveBeenCalledTimes(1);
      expect(mockUpdateCredential).not.toHaveBeenCalled();
    });

    it('says nothing until Firebase has loaded the stored user', async () => {
      const ready = defer<void>();
      const auth = mockAuth(null, () => ready.promise);
      const pushed = pushCredentialToWatch();
      await flushPromises();
      expect(mockClearCredential).not.toHaveBeenCalled();

      auth.currentUser = makeUser();
      ready.resolve();
      await pushed;
      expect(mockClearCredential).not.toHaveBeenCalled();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
    });

    it('drops a token that arrives after the user signed out', async () => {
      const token = defer<{token: string; expirationTime: string}>();
      const user = makeUser();
      user.getIdTokenResult.mockReturnValue(token.promise);
      const auth = mockAuth(user);
      const pushed = pushCredentialToWatch();
      await flushPromises();

      auth.currentUser = null;
      token.resolve({token: 'id-token', expirationTime: EXPIRATION_TIME});
      await pushed;
      expect(mockUpdateCredential).not.toHaveBeenCalled();
    });

    it('sends nothing more once a person is signing out', async () => {
      mockAuth(makeUser());
      await WatchBridge.markSignOut();
      await pushCredentialToWatch();
      expect(mockUpdateCredential).not.toHaveBeenCalled();
      expect(mockClearCredential).not.toHaveBeenCalled();
    });

    it('sends the flag, and the change when it is turned off', async () => {
      mockAuth(makeUser());
      mockFlags.standalone = true;
      await pushCredentialToWatch();
      mockFlags.standalone = false;
      await pushCredentialToWatch();
      expect(sentPayloads().map(({standalone}) => standalone)).toEqual([
        true,
        false,
      ]);
    });

    it('leaves the flag out while there is no config to read it from', async () => {
      mockAuth(makeUser());
      mockFlags.hasConfig = false;
      await pushCredentialToWatch();
      expect(sentPayloads()).toHaveLength(1);
      expect(sentPayloads()[0]).not.toHaveProperty('standalone');
    });
  });

  describe('the link code', () => {
    /** Start the bridge the way `setup` does, with the flag on. */
    function start(user: MockUser | null = makeUser()): MockAuth {
      mockFlags.standalone = true;
      const auth = mockAuth(user);
      WatchBridge.init();
      reportSession();
      return auth;
    }

    /** Firebase tells its listeners who is signed in now. */
    const signInOrRefreshToken = (auth: MockAuth) =>
      trigger(auth.onIdTokenChanged, 0, auth.currentUser);
    const comeToForeground = () => trigger(addBecameActiveListener, 0);
    const reportWatchChange = () => trigger(mockListenToWatch, 1);
    const changeFlags = () => trigger(mockSubscribeToFlags, 0);

    /** Long enough for a throttled push to go out. */
    const waitForPush = () => jest.advanceTimersByTimeAsync(2500);

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('is asked for with the device ID and sent to the watch', async () => {
      const auth = start();
      signInOrRefreshToken(auth);
      await waitForPush();
      expect(requestLinkCode).toHaveBeenCalledTimes(1);
      expect(requestLinkCode).toHaveBeenCalledWith(
        expect.objectContaining(SENT_BY_PHONE),
      );
      expect(sentPayloads().at(-1)).toMatchObject({
        uid: 'uid-42',
        standalone: true,
        linkCode: 'code-1',
      });
    });

    it('is asked for on the server of the environment, once that is known', async () => {
      start();
      comeToForeground();
      await waitForPush();
      expect(requestedUrls).toEqual(['https://api.test/v1/watch/link-code']);
    });

    it.each<[string, () => void]>([
      ['the app comes to the front', comeToForeground],
      ['the watch reports a change', reportWatchChange],
    ])('is asked for when %s', async (_when, happen) => {
      start();
      happen();
      await waitForPush();
      expect(requestLinkCode).toHaveBeenCalledTimes(1);
      expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});
    });

    it('is asked for when the config turns the flag on', async () => {
      start();
      mockFlags.standalone = false;
      mockFlags.hasConfig = false;
      changeFlags();
      await waitForPush();
      expect(requestLinkCode).not.toHaveBeenCalled();

      mockFlags.standalone = true;
      mockFlags.hasConfig = true;
      changeFlags();
      await waitForPush();
      expect(requestLinkCode).toHaveBeenCalledTimes(1);

      // The config comes with every app open, mostly without a change.
      requestLinkCode.mockClear();
      mockGetWatchState.mockClear();
      changeFlags();
      await waitForPush();
      expect(mockGetWatchState).not.toHaveBeenCalled();
    });

    it('is asked for when the watch is linked to another account', async () => {
      mockGetWatchState.mockResolvedValue({
        isWatchAppInstalled: true,
        linkedUid: 'uid-7',
      });
      signInOrRefreshToken(start());
      await waitForPush();
      expect(requestLinkCode).toHaveBeenCalledTimes(1);
    });

    it.each<[string, () => MockAuth]>([
      [
        'the flag is off',
        () => {
          const auth = start();
          mockFlags.standalone = false;
          return auth;
        },
      ],
      [
        'the flag is not known yet',
        () => {
          const auth = start();
          mockFlags.hasConfig = false;
          return auth;
        },
      ],
      ['nobody is signed in', () => start(null)],
      [
        'no watch has the app',
        () => {
          mockGetWatchState.mockResolvedValue({isWatchAppInstalled: false});
          return start();
        },
      ],
      [
        'the watch is linked to this account',
        () => {
          mockGetWatchState.mockResolvedValue({
            isWatchAppInstalled: true,
            linkedUid: 'uid-42',
          });
          return start();
        },
      ],
    ])('is not asked for when %s', async (_when, prepare) => {
      const auth = prepare();
      signInOrRefreshToken(auth);
      comeToForeground();
      reportWatchChange();
      await waitForPush();
      expect(requestLinkCode).not.toHaveBeenCalled();
      sentPayloads().forEach(payload =>
        expect(payload).not.toHaveProperty('linkCode'),
      );
    });

    it('is asked for once, however many things happen meanwhile', async () => {
      const answer = defer<ServerAnswer>();
      requestLinkCode.mockReturnValue(answer.promise);
      const auth = start();
      signInOrRefreshToken(auth);
      comeToForeground();
      reportWatchChange();
      await waitForPush();
      comeToForeground();
      await waitForPush();
      expect(requestLinkCode).toHaveBeenCalledTimes(1);

      answer.resolve(linkCodeAnswer('code-1'));
      await waitForPush();
      expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});
    });

    it.each<[string, () => Promise<ServerAnswer>]>([
      ['a request that got no answer', () => Promise.reject(new Error('gone'))],
      [
        'a sign-in that is too old',
        () => Promise.resolve({status: 403, code: 'sign_in_too_old'}),
      ],
      ['a refused token', () => Promise.resolve({status: 401})],
      ['an expired token', () => Promise.resolve({jsonCode: 407})],
      ['an answer without a code', () => Promise.resolve({jsonCode: 200})],
      ['a request that hangs', () => new Promise(() => {})],
    ])(
      'is asked for again after %s, but not on its own',
      async (_kind, fail) => {
        requestLinkCode.mockImplementationOnce(fail);
        start();
        comeToForeground();
        await jest.advanceTimersByTimeAsync(10 * 60 * 1000);
        expect(requestLinkCode).toHaveBeenCalledTimes(1);

        comeToForeground();
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(2);
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});
      },
    );

    it.each([
      ['a day', 30 * DAY_MS, DAY_MS],
      ['the time it is valid for, if that is shorter', HOUR_MS, HOUR_MS],
    ])(
      'is replaced after %s when the watch has not used it',
      async (_time, validForMs, freshForMs) => {
        requestLinkCode.mockResolvedValue(linkCodeAnswer('code-1', validForMs));
        start();
        const fetchedAt = Date.now();
        comeToForeground();
        await waitForPush();

        requestLinkCode.mockResolvedValue(
          linkCodeAnswer('code-2', 30 * DAY_MS),
        );
        jest.setSystemTime(fetchedAt + freshForMs - 60 * 1000);
        comeToForeground();
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(1);

        jest.setSystemTime(fetchedAt + freshForMs + 60 * 1000);
        comeToForeground();
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(2);
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-2'});
      },
    );

    it('is forgotten once the watch is linked, and asked for again when it no longer is', async () => {
      start();
      comeToForeground();
      await waitForPush();

      mockGetWatchState.mockResolvedValue({
        isWatchAppInstalled: true,
        linkedUid: 'uid-42',
      });
      reportWatchChange();
      await waitForPush();
      await pushCredentialToWatch();
      expect(sentPayloads().at(-1)).not.toHaveProperty('linkCode');
      expect(requestLinkCode).toHaveBeenCalledTimes(1);

      requestLinkCode.mockResolvedValue(linkCodeAnswer('code-2'));
      mockGetWatchState.mockResolvedValue({isWatchAppInstalled: true});
      reportWatchChange();
      await waitForPush();
      expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-2'});
    });

    it('is not sent any more once the flag is off', async () => {
      start();
      comeToForeground();
      await waitForPush();

      mockFlags.standalone = false;
      changeFlags();
      await waitForPush();
      expect(sentPayloads().at(-1)).toMatchObject({standalone: false});
      expect(sentPayloads().at(-1)).not.toHaveProperty('linkCode');
    });

    it('never reaches the next account', async () => {
      const answer = defer<ServerAnswer>();
      requestLinkCode.mockReturnValueOnce(answer.promise);
      const auth = start();
      signInOrRefreshToken(auth);
      await waitForPush();

      auth.currentUser = makeUser('uid-7');
      requestLinkCode.mockResolvedValue(linkCodeAnswer('code-2'));
      signInOrRefreshToken(auth);
      answer.resolve(linkCodeAnswer('code-1'));
      await waitForPush();
      expect(sentPayloads().at(-1)).toMatchObject({
        uid: 'uid-7',
        linkCode: 'code-2',
      });
      expect(JSON.stringify(sentPayloads())).not.toContain('code-1');
    });

    it.each<[string, string]>([
      ['another account', 'uid-7'],
      ['the same account', 'uid-42'],
    ])(
      'at hand is not sent in a later login of %s',
      async (_account, nextUid) => {
        const auth = start();
        comeToForeground();
        await waitForPush();
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});

        // Before anything has asked whether the code still counts.
        auth.currentUser = makeUser(nextUid);
        await pushCredentialToWatch();
        expect(sentPayloads().at(-1)).toMatchObject({uid: nextUid});
        expect(sentPayloads().at(-1)).not.toHaveProperty('linkCode');
      },
    );

    it('for the next account outlives a late answer for the last one', async () => {
      const lateAnswer = defer<ServerAnswer>();
      requestLinkCode.mockReturnValueOnce(lateAnswer.promise);
      const auth = start();
      signInOrRefreshToken(auth);
      await waitForPush();

      auth.currentUser = makeUser('uid-7');
      requestLinkCode.mockResolvedValue(linkCodeAnswer('code-2'));
      signInOrRefreshToken(auth);
      await waitForPush();
      lateAnswer.resolve(linkCodeAnswer('code-1'));
      await waitForPush();

      comeToForeground();
      await waitForPush();
      expect(requestLinkCode).toHaveBeenCalledTimes(2);
      expect(sentPayloads().at(-1)).toMatchObject({
        uid: 'uid-7',
        linkCode: 'code-2',
      });
    });

    it.each<[string, () => Promise<unknown>]>([
      [
        'a person signed out',
        () => Promise.all([WatchBridge.markSignOut(), WatchBridge.unlink()]),
      ],
      ['the login ended by itself', () => Promise.resolve()],
    ])(
      'that was not used is replaced after %s and the same account is back',
      async (_reason, leave) => {
        const auth = start();
        comeToForeground();
        await waitForPush();
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});

        requestLinkCode.mockResolvedValue(linkCodeAnswer('code-2'));
        mockUpdateCredential.mockClear();
        await leave();
        auth.currentUser = null;
        signInOrRefreshToken(auth);
        auth.currentUser = makeUser();
        signInOrRefreshToken(auth);
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(2);
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-2'});
        expect(JSON.stringify(sentPayloads())).not.toContain('code-1');
      },
    );

    it('is not asked for while a person is signing out', async () => {
      start();
      await WatchBridge.markSignOut();
      comeToForeground();
      reportWatchChange();
      await waitForPush();
      expect(requestLinkCode).not.toHaveBeenCalled();
    });

    it('is replaced at once when the sign-out failed', async () => {
      start();
      comeToForeground();
      await waitForPush();

      requestLinkCode.mockResolvedValue(linkCodeAnswer('code-2'));
      await WatchBridge.markSignOut();
      expect(mockCancelSignOut).not.toHaveBeenCalled();
      WatchBridge.cancelSignOut();
      await waitForPush();
      expect(mockCancelSignOut).toHaveBeenCalledTimes(1);
      expect(requestLinkCode).toHaveBeenCalledTimes(2);
      expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-2'});
    });

    describe('after a sign-in', () => {
      /**
       * What the native module remembers across launches: the last code that
       * went out in this login. The watch is linked when it reports that one,
       * and it goes on reporting the code it used until it uses another.
       */
      let sentCode: string | undefined;
      let usedCode: string;

      beforeEach(() => {
        sentCode = 'code-0';
        usedCode = 'code-0';
        mockClearCredential.mockImplementation(() => {
          sentCode = undefined;
        });
        mockUpdateCredential.mockImplementation(
          ({linkCode}: {linkCode?: string}) => {
            sentCode = linkCode ?? sentCode;
          },
        );
        mockGetWatchState.mockImplementation(() =>
          Promise.resolve({
            isWatchAppInstalled: true,
            ...(sentCode === usedCode ? {linkedUid: 'uid-42'} : {}),
            ...(sentCode ? {linkCodeSentFor: 'uid-42'} : {}),
          }),
        );
      });

      afterEach(() => {
        mockClearCredential.mockReset();
        mockUpdateCredential.mockReset();
        mockGetWatchState.mockReset();
      });

      /** The app is closed and opened again. The native memory stays. */
      function relaunch(user: MockUser | null): MockAuth {
        [
          mockListenToWatch,
          mockSubscribeToFlags,
          addBecameActiveListener,
          connectToOnyx,
        ].forEach(mock => mock.mockClear());
        loadModule();
        return start(user);
      }

      it('is not asked for by a launch with a stored user', async () => {
        signInOrRefreshToken(start());
        await waitForPush();
        expect(mockClearCredential).not.toHaveBeenCalled();
        expect(sentPayloads()).toHaveLength(1);
        expect(requestLinkCode).not.toHaveBeenCalled();
      });

      it('is asked for once, although the watch reports the old link', async () => {
        const auth = start();
        signInOrRefreshToken(auth);
        await waitForPush();
        auth.currentUser = null;
        signInOrRefreshToken(auth);
        await waitForPush();
        auth.currentUser = makeUser();
        signInOrRefreshToken(auth);
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(1);
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});

        comeToForeground();
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(1);
      });

      it('is asked for on a fresh install', async () => {
        const auth = start(null);
        signInOrRefreshToken(auth);
        await waitForPush();
        auth.currentUser = makeUser();
        signInOrRefreshToken(auth);
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(1);
      });

      it('is asked for however quickly the sign-in follows', async () => {
        const auth = start();
        signInOrRefreshToken(auth);
        auth.currentUser = null;
        signInOrRefreshToken(auth);
        auth.currentUser = makeUser();
        signInOrRefreshToken(auth);
        await waitForPush();
        expect(mockClearCredential).toHaveBeenCalledTimes(1);
        expect(requestLinkCode).toHaveBeenCalledTimes(1);
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});
      });

      it('is still owed when the app was closed before it came', async () => {
        const auth = start(null);
        signInOrRefreshToken(auth);
        await waitForPush();
        requestLinkCode.mockReturnValueOnce(new Promise(() => {}));
        auth.currentUser = makeUser();
        signInOrRefreshToken(auth);
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(1);

        signInOrRefreshToken(relaunch(makeUser()));
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(2);
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});

        // The watch uses it, and the launches after that need none.
        usedCode = 'code-1';
        signInOrRefreshToken(relaunch(makeUser()));
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(2);
      });

      it('is replaced after a day while the watch still reports the old link', async () => {
        const auth = start(null);
        signInOrRefreshToken(auth);
        auth.currentUser = makeUser();
        signInOrRefreshToken(auth);
        await waitForPush();
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});

        requestLinkCode.mockResolvedValue(linkCodeAnswer('code-2'));
        jest.setSystemTime(Date.now() + 23 * HOUR_MS);
        comeToForeground();
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(1);

        jest.setSystemTime(Date.now() + 2 * HOUR_MS);
        comeToForeground();
        await waitForPush();
        expect(requestLinkCode).toHaveBeenCalledTimes(2);
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-2'});
      });
    });

    it('waits for a launch that has not loaded the user yet', async () => {
      // The first thing Onyx reports is the live session, before Firebase is
      // done. That must not read as a sign-out.
      const ready = defer<void>();
      mockFlags.standalone = true;
      const auth = mockAuth(null, () => ready.promise);
      WatchBridge.init();
      reportSession();
      comeToForeground();
      await waitForPush();
      expect(mockClearCredential).not.toHaveBeenCalled();

      auth.currentUser = makeUser();
      ready.resolve();
      signInOrRefreshToken(auth);
      await waitForPush();
      expect(mockClearCredential).not.toHaveBeenCalled();
      expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-1'});
    });
  });

  describe('the live session', () => {
    const waitForPush = () => jest.advanceTimersByTimeAsync(2500);

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it.each<[string, DrinkingSession | undefined]>([
      ['there is one', liveSession],
      ['there is none', undefined],
    ])(
      'is known before the first push, which follows at once when %s',
      async (_what, session) => {
        const auth = mockAuth(makeUser());
        WatchBridge.init();
        trigger(auth.onIdTokenChanged, 0, auth.currentUser);
        await waitForPush();
        expect(mockUpdateCredential).not.toHaveBeenCalled();

        reportSession(session);
        await jest.advanceTimersByTimeAsync(0);
        expect(sentPayloads()).toEqual([
          expect.objectContaining({uid: 'uid-42'}),
        ]);
        expect(sentPayloads().at(0)?.ongoingSession).toBe(
          serializeOngoingSession(session),
        );
      },
    );

    it('is waited for ten seconds, then the token goes out without it', async () => {
      const auth = mockAuth(makeUser());
      WatchBridge.init();
      trigger(auth.onIdTokenChanged, 0, auth.currentUser);
      await jest.advanceTimersByTimeAsync(9900);
      expect(mockUpdateCredential).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(100);
      expect(sentPayloads()).toHaveLength(1);
      // Not JSON, so the watch doesn't take it for "no session".
      const {ongoingSession} = sentPayloads()[0];
      expect(() => JSON.parse(ongoingSession as string) as unknown).toThrow();

      reportSession();
      await waitForPush();
      expect(sentPayloads()).toHaveLength(2);
      expect(sentPayloads()[1].ongoingSession).toBeUndefined();
    });

    it('does not hold back a sign-out', async () => {
      const auth = mockAuth(null);
      WatchBridge.init();
      trigger(auth.onIdTokenChanged, 0, null);
      await waitForPush();
      expect(mockClearCredential).toHaveBeenCalledTimes(1);
    });

    it('that changed during a sign-out goes out when that failed', async () => {
      mockAuth(makeUser());
      WatchBridge.init();
      reportSession();
      await waitForPush();
      await WatchBridge.markSignOut();
      reportSession(liveSession);
      await waitForPush();
      expect(sentPayloads()).toHaveLength(1);

      WatchBridge.cancelSignOut();
      await waitForPush();
      expect(sentPayloads()).toHaveLength(2);
      expect(sentPayloads().at(-1)).toHaveProperty('ongoingSession');
    });

    it('goes out again once the login is resumed, and nothing before', async () => {
      mockAuth(makeUser());
      WatchBridge.init();
      reportSession();
      await waitForPush();
      await WatchBridge.markSignOut();
      WatchBridge.resumeLogin();
      await waitForPush();
      expect(sentPayloads()).toHaveLength(1);
      expect(mockCancelSignOut).not.toHaveBeenCalled();

      reportSession(liveSession);
      await waitForPush();
      expect(sentPayloads()).toHaveLength(2);
    });
  });

  describe('markSignOut', () => {
    beforeEach(() => {
      mockAuth(makeUser());
    });

    it('names the account, and says no more while the login is there', async () => {
      await WatchBridge.markSignOut();
      expect(mockMarkSignOut).toHaveBeenCalledWith('uid-42');
      expect(mockClearCredential).not.toHaveBeenCalled();
    });

    it('tells the watch again when the login had ended before', async () => {
      const auth = mockAuth(null);
      WatchBridge.init();
      trigger(auth.onIdTokenChanged, 0, null);
      expect(mockClearCredential).toHaveBeenCalledTimes(1);

      const stored = defer<void>();
      mockMarkSignOut.mockReturnValue(stored.promise);
      const marked = WatchBridge.markSignOut();
      await flushPromises();
      expect(mockMarkSignOut).toHaveBeenCalledWith(null);
      expect(mockClearCredential).toHaveBeenCalledTimes(1);

      stored.resolve();
      await marked;
      expect(mockClearCredential).toHaveBeenCalledTimes(2);
    });

    it('waits until the native module has stored it', async () => {
      const stored = defer<void>();
      mockMarkSignOut.mockReturnValue(stored.promise);
      const settled = jest.fn();
      WatchBridge.markSignOut().then(settled);
      await flushPromises();
      expect(mockMarkSignOut).toHaveBeenCalledTimes(1);
      expect(settled).not.toHaveBeenCalled();

      stored.resolve();
      await flushPromises();
      expect(settled).toHaveBeenCalledTimes(1);
    });

    it('never rejects', async () => {
      mockMarkSignOut.mockRejectedValue(new Error('gone'));
      await expect(WatchBridge.markSignOut()).resolves.toBeUndefined();
    });

    it('gives up waiting after three seconds', async () => {
      jest.useFakeTimers();
      try {
        mockMarkSignOut.mockReturnValue(new Promise(() => {}));
        const settled = jest.fn();
        WatchBridge.markSignOut().then(settled);
        await jest.advanceTimersByTimeAsync(3000);
        expect(settled).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('unlink', () => {
    beforeEach(() => {
      mockFlags.standalone = true;
      mockAuth(makeUser());
    });

    it('signs out the watch on the server', async () => {
      await WatchBridge.unlink();
      expect(requestUnlink).toHaveBeenCalledTimes(1);
      expect(requestUnlink).toHaveBeenCalledWith(
        expect.objectContaining(SENT_BY_PHONE),
      );
    });

    it('makes no call when the login is gone already', async () => {
      mockAuth(null);
      await WatchBridge.unlink();
      expect(requestUnlink).not.toHaveBeenCalled();
    });

    it.each<[string, () => void]>([
      [
        'the flag is off',
        () => {
          mockFlags.standalone = false;
        },
      ],
      [
        'there is no config',
        () => {
          mockFlags.standalone = false;
          mockFlags.hasConfig = false;
        },
      ],
    ])('depends on whether a code went out when %s', async (_when, prepare) => {
      prepare();
      await WatchBridge.unlink();
      expect(requestUnlink).not.toHaveBeenCalled();

      mockGetWatchState.mockResolvedValue({
        isWatchAppInstalled: true,
        linkCodeSentFor: 'uid-7',
      });
      await WatchBridge.unlink();
      expect(requestUnlink).not.toHaveBeenCalled();

      mockGetWatchState.mockResolvedValue({
        isWatchAppInstalled: true,
        linkCodeSentFor: 'uid-42',
      });
      await Promise.all([WatchBridge.unlink(), WatchBridge.unlink()]);
      expect(requestUnlink).toHaveBeenCalledTimes(1);
      expect(requestUnlink).toHaveBeenCalledWith(
        expect.objectContaining(SENT_BY_PHONE),
      );
    });

    it('makes no call when no watch has the app, unless a code went out', async () => {
      mockGetWatchState.mockResolvedValue({isWatchAppInstalled: false});
      await WatchBridge.unlink();
      expect(requestUnlink).not.toHaveBeenCalled();

      mockGetWatchState.mockResolvedValue({
        isWatchAppInstalled: false,
        linkCodeSentFor: 'uid-42',
      });
      await WatchBridge.unlink();
      expect(requestUnlink).toHaveBeenCalledTimes(1);
    });

    it('makes no call when the native module does not answer', async () => {
      mockGetWatchState.mockRejectedValue(new Error('gone'));
      await expect(WatchBridge.unlink()).resolves.toBeUndefined();
      expect(requestUnlink).not.toHaveBeenCalled();
    });

    it('leaves the next login alone when the native module answers late', async () => {
      jest.useFakeTimers();
      try {
        mockFlags.standalone = false;
        const auth = mockAuth(makeUser());
        const state = defer<Record<string, unknown>>();
        mockGetWatchState.mockReturnValue(state.promise);
        const settled = jest.fn();
        WatchBridge.unlink().then(settled);
        await jest.advanceTimersByTimeAsync(3000);
        expect(settled).toHaveBeenCalledTimes(1);

        auth.currentUser = makeUser();
        state.resolve({isWatchAppInstalled: true, linkCodeSentFor: 'uid-42'});
        await jest.advanceTimersByTimeAsync(100);
        expect(requestUnlink).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });

    it.each<[string, () => Promise<ServerAnswer>]>([
      ['there is no network', () => Promise.reject(new Error('offline'))],
      ['the token is refused', () => Promise.resolve({status: 401})],
    ])('never rejects when %s', async (_when, fail) => {
      requestUnlink.mockImplementation(fail);
      await expect(WatchBridge.unlink()).resolves.toBeUndefined();
    });

    it('is one call for two sign-outs at once', async () => {
      await Promise.all([WatchBridge.unlink(), WatchBridge.unlink()]);
      expect(requestUnlink).toHaveBeenCalledTimes(1);
    });

    it('gives up waiting after three seconds', async () => {
      jest.useFakeTimers();
      try {
        requestUnlink.mockReturnValue(new Promise(() => {}));
        const settled = jest.fn();
        WatchBridge.unlink().then(settled);
        await jest.advanceTimersByTimeAsync(2900);
        expect(settled).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(100);
        expect(settled).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    });

    it('stops the link code for the login that ends, not for the next one', async () => {
      jest.useFakeTimers();
      try {
        const answer = defer<ServerAnswer>();
        requestLinkCode.mockReturnValueOnce(answer.promise);
        const auth = mockAuth(makeUser());
        WatchBridge.init();
        reportSession();
        trigger(addBecameActiveListener, 0);
        await jest.advanceTimersByTimeAsync(2500);
        expect(requestLinkCode).toHaveBeenCalledTimes(1);

        // The code comes while the user is on the way out, and the watch,
        // which the server has just signed out, reports that.
        await Promise.all([WatchBridge.markSignOut(), WatchBridge.unlink()]);
        answer.resolve(linkCodeAnswer('code-1'));
        trigger(mockListenToWatch, 1);
        await jest.advanceTimersByTimeAsync(2500);
        expect(requestLinkCode).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(sentPayloads())).not.toContain('code-1');

        // The same account signs in again.
        auth.currentUser = makeUser();
        requestLinkCode.mockResolvedValue(linkCodeAnswer('code-2'));
        trigger(auth.onIdTokenChanged, 0, auth.currentUser);
        await jest.advanceTimersByTimeAsync(2500);
        expect(sentPayloads().at(-1)).toMatchObject({linkCode: 'code-2'});
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it('logs no token and no code', async () => {
    mockFlags.standalone = true;
    const user = makeUser();
    mockAuth(user);
    WatchBridge.init();
    requestLinkCode.mockResolvedValue({
      ...linkCodeAnswer('code-1'),
      expiresAt: undefined,
    });
    trigger(addBecameActiveListener, 0);
    await flushPromises();
    requestUnlink.mockRejectedValue(new Error('offline'));
    await WatchBridge.unlink();

    expect(mockLog).toHaveBeenCalledTimes(2);
    const logged = JSON.stringify(mockLog.mock.calls);
    expect(logged).not.toContain('code-1');
    expect(logged).not.toContain('id-token');
  });
});
