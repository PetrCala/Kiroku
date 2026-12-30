/**
 * Tests for the phone-side watch credential bridge wiring
 * (src/libs/WatchBridge/index.ios.ts; jest-expo resolves the .ios fork).
 * react-native and the heavy transitive imports are mocked so the real payload
 * assembly, dedupe, and signed-out paths run against a mock native module. The
 * profile inside the payload has its own test, buildWatchProfile.test.ts.
 */
import {readFileSync} from 'fs';
import {join} from 'path';
import type {WatchCredentialPayload} from '@libs/WatchBridge/types';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import pkg from '../../package.json';

const mockUpdateCredential = jest.fn<void, [WatchCredentialPayload]>();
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
type OnyxCallback = (value: unknown) => void;

/** The bridge's subscriptions, by key, for a test to answer. */
const mockOnyxCallbacks = new Map<string, OnyxCallback>();

// Without `__esModule` in the factory, babel's CJS interop hands default
// imports the whole mock object, which is exactly the shape these need.
jest.mock('react-native-onyx', () => {
  const connect = ({key, callback}: {key: string; callback: OnyxCallback}) =>
    mockOnyxCallbacks.set(key, callback);
  return {connect, connectWithoutView: connect};
});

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

let mockFlags: Record<string, boolean> = {};
let mockHasConfig = true;
const mockSubscribeToFlags = jest.fn();
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) => mockFlags[flag] ?? false,
  hasConfig: () => mockHasConfig,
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
    options?: {storedCopy?: DrinkingSession; onlyDrinksOf?: string},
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
  mockOnyxCallbacks.get(ONYXKEYS.ONGOING_SESSION_DATA)?.(session);
}

/** Everything a push waits for has been heard from, except the live session. */
function reportTheRest(auth: MockAuth): void {
  trigger(auth.onIdTokenChanged, 0, auth.currentUser);
  mockOnyxCallbacks.forEach((callback, key) => {
    if (key !== ONYXKEYS.ONGOING_SESSION_DATA) {
      callback(undefined);
    }
  });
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
    [CONST.NETWORK.CLIENT_HEADER]: `${pkg.version} ios dev`,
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
    mockOnyxCallbacks.clear();
    mockFlags = {};
    mockHasConfig = true;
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

    it('marks a shared session, going by the live copy or the stored one', () => {
      const solo = {
        id: '-V2abc',
        schema_version: 2,
        start_time: 1700000000000,
        ongoing: true,
      } as DrinkingSession;
      const sharedOf = (session: DrinkingSession, stored?: DrinkingSession) =>
        (
          JSON.parse(
            serializeOngoingSession(session, {storedCopy: stored}) ?? '',
          ) as {shared?: boolean}
        ).shared;

      expect(sharedOf(solo)).toBeUndefined();
      expect(sharedOf(solo, solo)).toBeUndefined();
      expect(sharedOf({...solo, shared: true})).toBe(true);
      expect(sharedOf(solo, {...solo, shared: true})).toBe(true);
    });

    it('can leave out the drinks of other people, but not removed ones', () => {
      const drink = (target?: string, more = {}) => ({
        ts: DRINK_TS,
        key: 'beer',
        count: 1,
        ...(target !== undefined && {target_uid: target}),
        ...more,
      });
      const session = {
        id: '-V2abc',
        schema_version: 2,
        start_time: 1700000000000,
        ongoing: true,
        shared: true,
        entries: {
          mine: drink('uid-42'),
          removed: drink('uid-42', {deleted: true}),
          unnamed: drink(),
          empty: drink(''),
          poured: drink('uid-42', {poured_by: 'uid-jana'}),
          theirs: drink('uid-jana'),
          theirsRemoved: drink('uid-jana', {deleted: true}),
          nobodys: drink('unclaimed'),
        },
      } as unknown as DrinkingSession;
      const idsOf = (json: string | undefined) =>
        Object.keys((JSON.parse(json ?? '') as DrinkingSession).entries ?? {});

      expect(
        idsOf(serializeOngoingSession(session, {onlyDrinksOf: 'uid-42'})),
      ).toEqual(['mine', 'removed', 'unnamed', 'empty', 'poured']);
      expect(idsOf(serializeOngoingSession(session))).toEqual(
        Object.keys(session.entries ?? {}),
      );
      expect(
        JSON.parse(
          serializeOngoingSession(
            {...session, entries: {theirs: session.entries?.theirs}} as never,
            {onlyDrinksOf: 'uid-42'},
          ) ?? '',
        ),
      ).not.toHaveProperty('entries');
    });

    // PhonePayloadTests.swift checks that the watch reads the same file right.
    it('sends what the watch is tested against', () => {
      const {ongoingSession} = JSON.parse(
        readFileSync(
          join(
            __dirname,
            '../../ios/KirokuWatchCore/Tests/KirokuWatchCoreTests/Fixtures/phonePayload.json',
          ),
          'utf8',
        ),
      ) as {ongoingSession: unknown};
      const start = Date.UTC(2026, 10, 20, 18);
      const minute = 60_000;
      const drink = (after: number, key: string, more = {}) => ({
        ts: start + after * minute,
        key,
        count: 1,
        source: 'phone',
        author_uid: 'uid-me',
        target_uid: 'uid-me',
        created_at: start + after * minute,
        ...more,
      });
      const session = {
        id: '-SamplePhoneSession0',
        schema_version: 2,
        name: 'Oslava u Žofie',
        visibility: 'private',
        start_time: start,
        end_time: start,
        blackout: false,
        note: 'made up',
        timezone: 'Europe/Prague',
        type: 'live',
        ongoing: true,
        shared: true,
        entries: {
          customBeer: drink(5, 'beer', {volume_ml: 400, abv: 0.07}),
          plainWine: drink(40, 'wine', {
            source: 'watch',
            author_uid: 'uid-jana',
            round_id: 'round1',
          }),
          removedShot: drink(50, 'strong_shot', {
            edited_at: start + 51 * minute,
            deleted: true,
          }),
          janasWine: drink(40, 'wine', {
            author_uid: 'uid-jana',
            target_uid: 'uid-jana',
            round_id: 'round1',
          }),
        },
        photos: {photo1: {}},
      } as unknown as DrinkingSession;

      expect(
        JSON.parse(
          serializeOngoingSession(session, {onlyDrinksOf: 'uid-me'}) ?? '',
        ),
      ).toEqual(ongoingSession);
    });

    it('leaves out whom a round was had with, and nothing else about the drink', () => {
      const drink = {
        ts: DRINK_TS,
        key: 'beer',
        count: 1,
        source: 'phone',
        author_uid: 'uid-42',
        target_uid: 'uid-42',
        created_at: DRINK_TS,
        round_id: '-Round1',
      };
      const json = serializeOngoingSession({
        id: '-V2abc',
        schema_version: 2,
        start_time: 1700000000000,
        ongoing: true,
        joined_id: '-Link1',
        entries: {
          own: {...drink, round_targets: {theirs: 'uid-43'}},
          poured: {...drink, poured_by: 'uid-43'},
        },
      } as unknown as DrinkingSession);
      const parsed = JSON.parse(json ?? '') as Record<string, unknown>;
      expect(parsed.entries).toEqual({own: drink, poured: drink});
      expect(parsed).not.toHaveProperty('joined_id');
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
        watchRebuild: false,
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
      mockFlags.WATCH_STANDALONE = true;
      await pushCredentialToWatch();
      mockFlags.WATCH_STANDALONE = false;
      await pushCredentialToWatch();
      expect(sentPayloads().map(({standalone}) => standalone)).toEqual([
        true,
        false,
      ]);
    });

    it('leaves the flag out while there is no config to read it from', async () => {
      mockAuth(makeUser());
      mockHasConfig = false;
      await pushCredentialToWatch();
      expect(sentPayloads()).toHaveLength(1);
      expect(sentPayloads()[0]).not.toHaveProperty('standalone');
    });
  });

  /** On a device, Onyx tells every listener what it has, or that it has nothing. */
  const readStore = () =>
    mockOnyxCallbacks.forEach(callback => callback(undefined));

  describe('the link code', () => {
    /**
     * Start the bridge the way `setup` does. The flag goes on once everything
     * a push waits for has been read, so that the test says what happens next.
     */
    function start(user: MockUser | null = makeUser()): MockAuth {
      const auth = mockAuth(user);
      WatchBridge.init();
      readStore();
      trigger(auth.onIdTokenChanged, 0, user);
      mockFlags.WATCH_STANDALONE = true;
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
      mockFlags.WATCH_STANDALONE = false;
      mockHasConfig = false;
      changeFlags();
      await waitForPush();
      expect(requestLinkCode).not.toHaveBeenCalled();

      mockFlags.WATCH_STANDALONE = true;
      mockHasConfig = true;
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
          mockFlags.WATCH_STANDALONE = false;
          return auth;
        },
      ],
      [
        'the flag is not known yet',
        () => {
          const auth = start();
          mockHasConfig = false;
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

      mockFlags.WATCH_STANDALONE = false;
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
      mockFlags.WATCH_STANDALONE = true;
      const auth = mockAuth(null, () => ready.promise);
      WatchBridge.init();
      readStore();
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
        reportTheRest(auth);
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
      // One more for the timer that follows the ten seconds.
      await jest.advanceTimersByTimeAsync(101);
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
      const auth = mockAuth(makeUser());
      WatchBridge.init();
      reportTheRest(auth);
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
      const auth = mockAuth(makeUser());
      WatchBridge.init();
      reportTheRest(auth);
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
      mockFlags.WATCH_STANDALONE = true;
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
          mockFlags.WATCH_STANDALONE = false;
        },
      ],
      [
        'there is no config',
        () => {
          mockFlags.WATCH_STANDALONE = false;
          mockHasConfig = false;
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
        mockFlags.WATCH_STANDALONE = false;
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
        readStore();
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
    mockFlags.WATCH_STANDALONE = true;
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

  describe('after init', () => {
    const UID = 'uid-42';
    const V2_SESSION = {
      id: 'live1',
      schema_version: 2,
      start_time: 1700000000000,
      ongoing: true,
    } as DrinkingSession;

    /** What the store answers each of the bridge's subscriptions with. */
    const STORED: Record<string, unknown> = {
      [ONYXKEYS.ONGOING_SESSION_DATA]: V2_SESSION,
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[UID]: {}},
      [ONYXKEYS.HELD_SESSION_DELETE]: undefined,
      [ONYXKEYS.PREFERENCES]: {drinks_to_units: {beer: 1.25}},
      [ONYXKEYS.NVP_PREFERRED_LOCALE]: 'cs_cz',
      [ONYXKEYS.CONFIG]: {},
    };
    const KEYS = Object.keys(STORED);

    type FakeUser = {uid: string; getIdTokenResult: jest.Mock};
    let currentUser: FakeUser | null;
    let notifyAuth: (user: FakeUser | null) => void;

    /** Firebase's first answer, a new token, a sign-in or a sign-out. */
    const answerAuth = (user: FakeUser | null) => {
      currentUser = user;
      notifyAuth(user);
    };
    const answer = (key: string, value: unknown) =>
      mockOnyxCallbacks.get(key)?.(value);
    const answerAsStored = (key: string) => answer(key, STORED[key]);
    /** Past the throttle, with everything waiting on a promise done. */
    const settle = () => jest.advanceTimersByTimeAsync(3000);
    const lastPayload = () => {
      const payload = mockUpdateCredential.mock.lastCall?.[0];
      if (!payload) {
        throw new Error('Nothing has been pushed');
      }
      return payload;
    };
    const lastSession = () =>
      JSON.parse(lastPayload().ongoingSession ?? 'null') as DrinkingSession;

    const newUser = (uid = UID): FakeUser => ({
      uid,
      getIdTokenResult: jest.fn().mockResolvedValue({
        token: `token-${uid}`,
        expirationTime: EXPIRATION_TIME,
      }),
    });

    const start = async () => {
      answerAuth(newUser());
      KEYS.forEach(answerAsStored);
      await settle();
    };

    beforeEach(() => {
      jest.useFakeTimers();
      currentUser = null;
      getFirebaseAuth.mockImplementation(() => ({
        get currentUser() {
          return currentUser;
        },
        authStateReady: () => Promise.resolve(),
        onIdTokenChanged: (listener: typeof notifyAuth) => {
          notifyAuth = listener;
        },
      }));
      WatchBridge.init();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('subscribes to exactly the sources it waits for', () => {
      expect([...mockOnyxCallbacks.keys()].sort()).toEqual([...KEYS].sort());
    });

    it.each(KEYS)('pushes nothing until %s has been read', async key => {
      answerAuth(newUser());
      KEYS.filter(other => other !== key).forEach(answerAsStored);
      trigger(mockSubscribeToFlags, 0);
      await settle();
      expect(mockUpdateCredential).not.toHaveBeenCalled();

      answerAsStored(key);
      await settle();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
      expect(lastSession().id).toBe('live1');
    });

    it.each(KEYS)(
      'waits ten seconds for %s, then pushes without it',
      async key => {
        answerAuth(newUser());
        KEYS.filter(other => other !== key).forEach(answerAsStored);
        await jest.advanceTimersByTimeAsync(9900);
        expect(mockUpdateCredential).not.toHaveBeenCalled();

        await settle();
        expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
        expect(lastPayload().idToken).toBe(`token-${UID}`);
      },
    );

    it('pushes the token when the whole store stays silent, and the session once it is read', async () => {
      answerAuth(newUser());
      await jest.advanceTimersByTimeAsync(9900);
      expect(mockUpdateCredential).not.toHaveBeenCalled();

      await settle();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
      // Neither a session nor "there is none", which would end it on the watch.
      expect(lastPayload().ongoingSession).toBe('unread');

      answerAsStored(ONYXKEYS.ONGOING_SESSION_DATA);
      await settle();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(2);
      expect(lastSession().id).toBe('live1');
    });

    describe('says nothing about what stayed silent for ten seconds', () => {
      beforeEach(() => {
        mockFlags.SESSIONS_V2_SCHEMA = true;
        mockFlags.WATCH_REBUILD = true;
      });

      it('when that is everything', async () => {
        answerAuth(newUser());
        await jest.advanceTimersByTimeAsync(10000);
        await settle();
        expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
        expect(lastPayload().ongoingSession).toBe('unread');
        // Defaults would replace the user's settings on the watch.
        expect(lastPayload()).not.toHaveProperty('profile');

        KEYS.forEach(answerAsStored);
        await settle();
        expect(lastSession().id).toBe('live1');
        expect(lastPayload()).toHaveProperty('profile');
      });

      it('when only the live session does', async () => {
        const session = ONYXKEYS.ONGOING_SESSION_DATA;
        answerAuth(newUser());
        KEYS.filter(key => key !== session).forEach(answerAsStored);
        await jest.advanceTimersByTimeAsync(10000);
        await settle();
        expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
        expect(lastPayload().ongoingSession).toBe('unread');
        // It would count the live session's drinks as those of an earlier one.
        expect(lastPayload()).not.toHaveProperty('profile');

        answerAsStored(session);
        await settle();
        expect(lastSession().id).toBe('live1');
        expect(lastPayload()).toHaveProperty('profile');
      });

      it.each(KEYS.filter(key => key !== ONYXKEYS.ONGOING_SESSION_DATA))(
        'when only %s does, which the profile is made of',
        async key => {
          answerAuth(newUser());
          KEYS.filter(other => other !== key).forEach(answerAsStored);
          await jest.advanceTimersByTimeAsync(10000);
          await settle();
          expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
          expect(lastSession().id).toBe('live1');
          expect(lastPayload()).not.toHaveProperty('profile');

          answerAsStored(key);
          await settle();
          expect(lastPayload()).toHaveProperty('profile');
        },
      );

      it('and holds back no sign-out', async () => {
        answerAuth(null);
        expect(mockClearCredential).toHaveBeenCalledTimes(1);
      });
    });

    it('does not take an account that stays unknown for a sign-out', async () => {
      await jest.advanceTimersByTimeAsync(60000);
      expect(mockUpdateCredential).not.toHaveBeenCalled();
      expect(mockClearCredential).not.toHaveBeenCalled();

      answerAuth(newUser());
      await settle();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
    });

    it('pushes nothing more after ten seconds when all has been read', async () => {
      await start();
      await jest.advanceTimersByTimeAsync(60000);
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
      expect(lastSession().id).toBe('live1');
    });

    it('takes an account that is not restored yet for neither signed in nor out', async () => {
      KEYS.forEach(answerAsStored);
      await settle();
      expect(mockUpdateCredential).not.toHaveBeenCalled();
      expect(mockClearCredential).not.toHaveBeenCalled();

      answerAuth(newUser());
      await settle();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
    });

    it('waits for a value that follows an empty first report', async () => {
      answerAuth(newUser());
      KEYS.filter(key => key !== ONYXKEYS.ONGOING_SESSION_DATA).forEach(
        answerAsStored,
      );
      answer(ONYXKEYS.ONGOING_SESSION_DATA, undefined);
      // A few promises later, the way a store read ends.
      for (let turn = 0; turn < 5; turn++) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
      }
      answerAsStored(ONYXKEYS.ONGOING_SESSION_DATA);
      await settle();

      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
      expect(lastSession().id).toBe('live1');
    });

    it('pushes for a user with nothing stored', async () => {
      answerAuth(newUser());
      KEYS.forEach(key => answer(key, undefined));
      await settle();

      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
      expect(lastPayload()).not.toHaveProperty('ongoingSession');
    });

    it('sends a sign-out at once, read or not', () => {
      answerAuth(null);
      expect(mockClearCredential).toHaveBeenCalledTimes(1);
    });

    it('sends a sign-out at once in the middle of a burst', async () => {
      await start();
      answer(ONYXKEYS.ONGOING_SESSION_DATA, {...V2_SESSION, note: 'a'});
      answer(ONYXKEYS.ONGOING_SESSION_DATA, {...V2_SESSION, note: 'ab'});
      answerAuth(null);
      expect(mockClearCredential).toHaveBeenCalledTimes(1);

      mockUpdateCredential.mockClear();
      await settle();
      expect(mockUpdateCredential).not.toHaveBeenCalled();
      expect(mockClearCredential).toHaveBeenCalledTimes(1);
    });

    it('drops a push whose account signed out while its token was refreshed', async () => {
      let finishRefresh: (result: unknown) => void = () => {};
      const user = newUser();
      user.getIdTokenResult.mockReturnValue(
        new Promise(resolve => {
          finishRefresh = resolve;
        }),
      );
      answerAuth(user);
      KEYS.forEach(answerAsStored);
      await settle();
      expect(user.getIdTokenResult).toHaveBeenCalled();

      answerAuth(null);
      finishRefresh({token: 'late', expirationTime: EXPIRATION_TIME});
      await settle();
      expect(mockUpdateCredential).not.toHaveBeenCalled();
      expect(mockClearCredential).toHaveBeenCalledTimes(1);
    });

    it('marks a session that was shared after it started', async () => {
      await start();
      expect(lastSession().shared).toBeUndefined();

      answer(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [UID]: {live1: {...V2_SESSION, shared: true}},
      });
      await settle();
      expect(lastSession().shared).toBe(true);
    });

    it.each([
      {WATCH_REBUILD: false, SESSIONS_V2_SCHEMA: false, expected: false},
      {WATCH_REBUILD: true, SESSIONS_V2_SCHEMA: false, expected: false},
      {WATCH_REBUILD: false, SESSIONS_V2_SCHEMA: true, expected: false},
      {WATCH_REBUILD: true, SESSIONS_V2_SCHEMA: true, expected: true},
    ])(
      'says $expected with WATCH_REBUILD $WATCH_REBUILD and SESSIONS_V2_SCHEMA $SESSIONS_V2_SCHEMA',
      async ({expected, ...flags}) => {
        mockFlags = flags;
        await start();

        const payload = lastPayload();
        expect(payload.watchRebuild).toBe(expected);
        expect(payload.sessionsV2Schema).toBe(flags.SESSIONS_V2_SCHEMA);
        expect('profile' in payload).toBe(expected);
      },
    );

    it.each([
      {isRebuilt: true, ids: ['mine', 'removed']},
      {isRebuilt: false, ids: ['mine', 'removed', 'theirs']},
    ])(
      'sends the drinks $ids with WATCH_REBUILD $isRebuilt',
      async ({isRebuilt, ids}) => {
        mockFlags = {SESSIONS_V2_SCHEMA: true, WATCH_REBUILD: isRebuilt};
        await start();
        answer(ONYXKEYS.ONGOING_SESSION_DATA, {
          ...V2_SESSION,
          shared: true,
          entries: {
            mine: {ts: DRINK_TS, key: 'beer', count: 1, target_uid: UID},
            removed: {
              ts: DRINK_TS,
              key: 'beer',
              count: 1,
              target_uid: UID,
              deleted: true,
            },
            theirs: {ts: DRINK_TS, key: 'beer', count: 1, target_uid: 'jana'},
          },
        });
        await settle();

        expect(Object.keys(lastSession().entries ?? {})).toEqual(ids);
      },
    );

    it('follows the flag when it is switched remotely', async () => {
      mockFlags = {SESSIONS_V2_SCHEMA: true};
      await start();
      expect(lastPayload().watchRebuild).toBe(false);

      mockFlags = {SESSIONS_V2_SCHEMA: true, WATCH_REBUILD: true};
      trigger(mockSubscribeToFlags, 0);
      await settle();
      expect(lastPayload().watchRebuild).toBe(true);
      expect(mockUpdateCredential).toHaveBeenCalledTimes(2);
    });

    describe('with the rebuilt screens on', () => {
      const lastProfile = () =>
        JSON.parse(lastPayload().profile ?? 'null') as Record<string, unknown>;

      beforeEach(async () => {
        mockFlags = {SESSIONS_V2_SCHEMA: true, WATCH_REBUILD: true};
        await start();
      });

      it('sends the profile of the signed-in user', () => {
        expect(lastProfile()).toMatchObject({
          units: {beer: 1.25},
          servings: {},
          locale: 'cs_cz',
        });
      });

      it('pushes again when the profile changes, and only then', async () => {
        answer(ONYXKEYS.PREFERENCES, {
          drinks_to_units: {beer: 1.25},
          theme: 'dark',
        });
        await settle();
        expect(mockUpdateCredential).toHaveBeenCalledTimes(1);

        answer(ONYXKEYS.PREFERENCES, {drinks_to_units: {beer: 2}});
        await settle();
        expect(mockUpdateCredential).toHaveBeenCalledTimes(2);
        expect(lastProfile().units).toEqual({beer: 2});
      });

      it('follows the hours after which sessions close by themselves', async () => {
        expect(lastProfile()).not.toHaveProperty('autoCloseHours');

        answer(ONYXKEYS.CONFIG, {auto_close_default_hours: 24});
        await settle();
        expect(lastProfile().autoCloseHours).toBe(24);

        answer(ONYXKEYS.PREFERENCES, {
          drinks_to_units: {beer: 1.25},
          auto_close_sessions_after_hours: 'never',
        });
        await settle();
        expect(lastProfile()).not.toHaveProperty('autoCloseHours');
      });

      it("has the hour the user's day starts at once they chose one", async () => {
        const chosen = {drinks_to_units: {beer: 1.25}, day_start_hour: 6};
        const switchTo = async (isOn: boolean) => {
          mockFlags = {...mockFlags, DAY_BOUNDARY: isOn};
          trigger(mockSubscribeToFlags, 0);
          await settle();
        };
        const before = lastPayload().profile;

        answer(ONYXKEYS.PREFERENCES, chosen);
        await settle();
        // Not while the feature is off: the payload is what it was.
        expect(lastPayload().profile).toBe(before);

        await switchTo(true);
        expect(lastProfile().dayStartHour).toBe(6);

        answer(ONYXKEYS.PREFERENCES, {...chosen, day_start_hour: 0});
        await settle();
        expect(lastPayload().profile).toBe(before);

        answer(ONYXKEYS.PREFERENCES, chosen);
        await settle();
        expect(lastProfile().dayStartHour).toBe(6);
        await switchTo(false);
        expect(lastPayload().profile).toBe(before);
      });

      it('reads the servings from the user own list, without the live session', async () => {
        const beer = (volume: number, ts: number) => ({
          ...V2_SESSION,
          ongoing: undefined,
          entries: {
            e1: {
              ts,
              key: 'beer',
              count: 1,
              created_at: ts,
              volume_ml: volume,
              abv: 0.05,
            },
          },
        });
        answer(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [UID]: {
            earlier: beer(330, DRINK_TS),
            live1: beer(1000, DRINK_TS + 1),
          },
          friend: {theirs: beer(400, DRINK_TS + 2)},
        });
        await settle();
        expect(lastProfile().servings).toEqual({
          beer: {volume_ml: 330, abv: 0.05},
        });
      });

      it('leaves out a deleted session while that can be undone', async () => {
        const night = (volume: number, ts: number) => ({
          start_time: ts,
          schema_version: 2,
          entries: {
            e1: {
              ts,
              key: 'beer',
              count: 1,
              created_at: ts,
              volume_ml: volume,
              abv: 0.05,
            },
          },
        });
        const volume = () =>
          (lastProfile().servings as {beer?: {volume_ml: number}}).beer
            ?.volume_ml;
        answer(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [UID]: {older: night(330, DRINK_TS), newer: night(400, DRINK_TS + 1)},
        });
        await settle();
        expect(volume()).toBe(400);

        answer(ONYXKEYS.HELD_SESSION_DELETE, {userID: UID, sessionId: 'newer'});
        await settle();
        expect(volume()).toBe(330);

        answer(ONYXKEYS.HELD_SESSION_DELETE, undefined);
        await settle();
        expect(volume()).toBe(400);
      });

      it('sends a burst of taps as its first and its last state', async () => {
        mockUpdateCredential.mockClear();
        for (let tap = 1; tap <= 10; tap++) {
          answer(ONYXKEYS.ONGOING_SESSION_DATA, {
            ...V2_SESSION,
            note: `tap ${tap}`,
          });
          // eslint-disable-next-line no-await-in-loop
          await jest.advanceTimersByTimeAsync(100);
        }
        await settle();
        expect(mockUpdateCredential).toHaveBeenCalledTimes(2);
        expect(lastSession().note).toBe('tap 10');
      });
    });
  });
});
