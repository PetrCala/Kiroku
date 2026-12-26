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
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

const mockUpdateCredential = jest.fn<void, [WatchCredentialPayload]>();
const mockClearCredential = jest.fn();

jest.mock('react-native', () => ({
  NativeModules: {
    WatchBridge: {
      updateCredential: mockUpdateCredential,
      clearCredential: mockClearCredential,
    },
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

jest.mock('@libs/ApiUtils', () => ({
  getKirokuApiEnv: jest.fn(() => 'dev'),
}));

let mockFlags: Record<string, boolean> = {};
let mockNotifyFlagListeners: () => void = () => {};
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) => mockFlags[flag] ?? false,
  subscribe: (listener: () => void) => {
    mockNotifyFlagListeners = listener;
  },
}));

jest.mock('@libs/AppStateMonitor', () => ({
  addBecameActiveListener: jest.fn(),
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: jest.fn(),
}));

jest.mock('@libs/Log', () => ({hmmm: jest.fn()}));

const {getFirebaseAuth} = jest.requireMock<{getFirebaseAuth: jest.Mock}>(
  '@libs/Firebase/FirebaseApp',
);

const EXPIRATION_TIME = '2026-07-08T12:00:00.000Z';
const EXPIRATION_MS = 1783512000000;

type WatchBridgeJsModule = {
  default: {init: () => void};
  pushCredentialToWatch: () => Promise<void>;
  serializeOngoingSession: (
    session: DrinkingSession | undefined,
    options?: {storedCopy?: DrinkingSession; onlyDrinksOf?: string},
  ) => string | undefined;
};

describe('WatchBridge', () => {
  let init: () => void;
  let pushCredentialToWatch: WatchBridgeJsModule['pushCredentialToWatch'];
  let serializeOngoingSession: WatchBridgeJsModule['serializeOngoingSession'];

  beforeEach(() => {
    jest.clearAllMocks();
    mockOnyxCallbacks.clear();
    mockFlags = {};
    // Fresh module instance per test so the dedupe state resets.
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const watchBridge = require<WatchBridgeJsModule>('@libs/WatchBridge');
      init = watchBridge.default.init;
      pushCredentialToWatch = watchBridge.pushCredentialToWatch;
      serializeOngoingSession = watchBridge.serializeOngoingSession;
    });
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
    const mockSignedInUser = () => {
      getFirebaseAuth.mockReturnValue({
        currentUser: {
          uid: 'uid-42',
          getIdTokenResult: jest.fn().mockResolvedValue({
            token: 'id-token',
            expirationTime: EXPIRATION_TIME,
          }),
        },
      });
    };

    it('pushes the credential with expiresAt converted to epoch ms', async () => {
      mockSignedInUser();
      await pushCredentialToWatch();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
      expect(mockUpdateCredential).toHaveBeenCalledWith({
        idToken: 'id-token',
        uid: 'uid-42',
        expiresAt: EXPIRATION_MS,
        apiEnv: 'dev',
        sessionsV2Schema: false,
        watchRebuild: false,
      });
      expect(new Date(EXPIRATION_TIME).getTime()).toBe(EXPIRATION_MS);
    });

    it('dedupes identical payloads', async () => {
      mockSignedInUser();
      await pushCredentialToWatch();
      await pushCredentialToWatch();
      expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
    });

    it('clears the credential once when signed out', async () => {
      getFirebaseAuth.mockReturnValue({currentUser: null});
      await pushCredentialToWatch();
      await pushCredentialToWatch();
      expect(mockClearCredential).toHaveBeenCalledTimes(1);
      expect(mockUpdateCredential).not.toHaveBeenCalled();
    });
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
        onIdTokenChanged: (listener: typeof notifyAuth) => {
          notifyAuth = listener;
        },
      }));
      init();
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
      mockNotifyFlagListeners();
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
      mockNotifyFlagListeners();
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
          mockNotifyFlagListeners();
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
