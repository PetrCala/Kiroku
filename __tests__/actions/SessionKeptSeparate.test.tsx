/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds/asserts Onyx directly to model what the device holds */

/**
 * A live session of the user's own next to a friend's shared one they joined
 * with "Keep separate" (Sessions v2 RFC, decision 22). It runs all along, on
 * the server and in the cached list, while the live buffer holds the shared
 * one. So once that is over for them, whichever way, their own has to be in the
 * buffer again: Home, the start button, the lock screen and the watch all read
 * it there, and with the buffer empty the next live session would have the
 * server close it.
 *
 * Runs on the real pipeline with only the HTTP layer stubbed.
 */
import {act, render} from '@testing-library/react-native';
import type {User} from 'firebase/auth';
import React from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import StartSessionButtonAndPopover from '@components/StartSessionButtonAndPopover';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import HttpsError from '@libs/Errors/HttpsError';
import Navigation from '@libs/Navigation/Navigation';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as DS from '@userActions/DrinkingSession';
import * as SessionDelete from '@userActions/SessionDelete';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import EditSessionScreen from '@screens/DrinkingSession/EditSessionScreen';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  SessionEntry,
  SharedSession,
  UserDrinkingSessionsList,
} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));

jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) =>
    ['SHARED_SESSIONS', 'SESSION_OPS', 'SESSIONS_V2_SCHEMA'].includes(flag),
}));

const mockAuth = {currentUser: {uid: 'me'}};
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: mockAuth}),
}));

jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

let mockPushIdCounter = 0;
jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => {
    mockPushIdCounter += 1;
    return `-Nid${String(mockPushIdCounter).padStart(4, '0')}`;
  },
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({
  translateLocal: (key: string) => key,
  translate: (_locale: string, key: string) => key,
}));

// The start button is here for what it says and does, not for how it looks.
const mockShown: {items: PopoverMenuItem[]} = {items: []};
jest.mock('@components/PopoverMenu', () => ({
  __esModule: true,
  default: ({menuItems}: {menuItems: PopoverMenuItem[]}) => {
    mockShown.items = menuItems;
    return null;
  },
}));
jest.mock('@components/FloatingActionButton', () => ({
  __esModule: true,
  default: () => null,
}));
// The edit screen is here for what it holds back while it's open.
jest.mock('@components/DrinkingSessionWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
// What the start button does with its flag on has tests of its own.
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@hooks/useHomeDayMenu', () => ({
  __esModule: true,
  default: () => ({menuItems: [], dayList: null}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({shouldUseNarrowLayout: true}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({popoverMenuItem: {}, createMenuPositionSidebar: () => ({})}),
}));

jest.setTimeout(30000);

const ME = 'me';
const USER = {uid: ME} as User;
const SAM = 'sam';
const OWN = '-Nown';
const SHARED = '-Nshared';
const START = 1_700_000_000_000;
const SHARED_KEY = `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SHARED}` as const;
const OP = CONST.SESSION_OP.TYPE;

const DRINKS_TO_UNITS = {
  small_beer: 0.5,
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0.5,
  wine: 1,
};

function drink(key: SessionEntry['key']): SessionEntry {
  return {
    ts: START + 1000,
    key,
    count: 1,
    source: 'phone',
    author_uid: ME,
    target_uid: ME,
    created_at: START + 1000,
  };
}

function session(
  id: DrinkingSessionId,
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    id,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    ...overrides,
  };
}

const own = session(OWN, {entries: {beer1: drink('beer')}});
const slice = session(SHARED, {
  start_time: START + 5000,
  shared: true,
  entries: {wine1: drink('wine')},
});

function sharedSession(adminID: string): SharedSession {
  const members = Object.fromEntries(
    [ME, SAM].map(uid => [
      uid,
      {
        role: uid === adminID ? 'admin' : 'member',
        status: 'active',
        joined_at: 1,
      },
    ]),
  );
  return {
    start_time: START + 5000,
    end_time: START + 5000,
    timezone: 'Europe/Prague',
    ongoing: true,
    admin_uid: adminID,
    members,
    entries: {wine1: drink('wine')},
  } as unknown as SharedSession;
}

function mergeSessions(sessions: Record<string, unknown>): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: sessions} as unknown as UserDrinkingSessionsList,
  };
}

/** What the user is sent when the shared session goes on without them. */
function out(memberStatus: 'left' | 'removed'): OnyxUpdate[] {
  return [
    {onyxMethod: Onyx.METHOD.SET, key: SHARED_KEY, value: null},
    mergeSessions({
      [SHARED]: {
        member_status: memberStatus,
        ongoing: false,
        end_time: START + 9000,
      },
    }),
  ];
}

/** And when its host has ended it. */
const ENDED: OnyxUpdate[] = [
  {
    onyxMethod: Onyx.METHOD.MERGE,
    key: SHARED_KEY,
    value: {ongoing: false, end_time: START + 9000},
  },
  mergeSessions({[SHARED]: {ongoing: false, end_time: START + 9000}}),
];

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

function readOnyx<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise<T | undefined>(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read, of the store and not of a screen
    const connection = Onyx.connect({
      key,
      reuseConnection: false,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

const readLive = () => readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA);

async function readStored(): Promise<DrinkingSessionList> {
  const all = await readOnyx<UserDrinkingSessionsList>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return all?.[ME] ?? {};
}

/** The ids the live buffer goes through from here on, `null` when it's empty. */
async function watchLive() {
  const ids: Array<string | null> = [];
  // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only: every value the buffer takes, not just the last one a render would show
  const connection = Onyx.connect({
    key: ONYXKEYS.ONGOING_SESSION_DATA,
    reuseConnection: false,
    callback: value => {
      const id = value?.id ?? null;
      if (ids.at(-1) !== id) {
        ids.push(id);
      }
    },
  });
  await settle();
  return {ids, stop: () => Onyx.disconnect(connection)};
}

type SentOp = {
  type: string;
  sessionId: DrinkingSessionId;
  payload: SessionEntry & {entryId: string};
};

function sentOps(): Array<[string, DrinkingSessionId]> {
  return (mockXhr.mock.calls as Array<[string, SentOp]>)
    .filter(([command]) => command === WRITE_COMMANDS.SESSION_OP)
    .map(([, {type, sessionId}]) => [type, sessionId]);
}

/** The server's yes to everything. A drink comes back in the cached list. */
function acceptAll(answers: Record<string, OnyxUpdate[]> = {}): void {
  let lastUpdateID = 100;
  mockXhr.mockImplementation(
    (_command: string, {type, sessionId, payload}: SentOp) => {
      lastUpdateID += 1;
      const onyxData = [...(answers[type] ?? [])];
      if (type === OP.ADD_ENTRY) {
        const {entryId, ...entry} = payload;
        onyxData.push(
          mergeSessions({[sessionId]: {entries: {[entryId]: entry}}}),
        );
      }
      return Promise.resolve({jsonCode: 200, onyxData, lastUpdateID});
    },
  );
}

async function setOffline(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

async function goOnline(): Promise<void> {
  await setOffline(false);
  SequentialQueue.flush();
  await SequentialQueue.waitForIdle();
  await settle();
}

/** An update from the server that this device didn't ask for. */
async function receive(updates: OnyxUpdate[]): Promise<void> {
  await Onyx.update(updates);
  await settle();
}

async function seed({
  shared = sharedSession(SAM),
  stored = {[OWN]: own, [SHARED]: slice},
  live = slice,
}: {
  shared?: SharedSession;
  stored?: DrinkingSessionList;
  live?: DrinkingSession;
} = {}): Promise<void> {
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, live);
  await Onyx.multiSet({
    [SHARED_KEY]: shared,
    [ONYXKEYS.ONGOING_SESSION_DATA]: live,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: stored},
  });
  await settle();
}

/**
 * Join the shared session with a drink in the user's own still unsent: the join
 * waits for it only so long (`SharedSessionJoin.settleOwnSessionWrites`).
 */
async function joinWithUnsentDrink(): Promise<void> {
  await seed({live: own});
  await setOffline(true);
  DS.addSessionEntry(OWN, {drinkKey: 'wine', drinksToUnits: DRINKS_TO_UNITS});
  await settle();
  await DS.adoptLiveSession(slice, SHARED, 90);
  await settle();
  expect((await readLive())?.id).toBe(SHARED);
  expect(DS.hasPendingSessionWrite(OWN)).toBe(true);
}

const drinkKeys = (of: DrinkingSession | undefined) =>
  Object.values(of?.entries ?? {}).map(({key}) => key);

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockPushIdCounter = 0;
  mockXhr.mockReset();
  jest.mocked(Navigation.navigate).mockClear();
  acceptAll({[OP.LEAVE]: out('left')});
  SequentialQueue.resetQueue();
  SessionDelete.forgetHeldSessionDelete();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    // Resolve NetworkStore readiness (it waits for SESSION + CREDENTIALS).
    [ONYXKEYS.SESSION]: {authToken: 'tok', userID: ME},
    [ONYXKEYS.CREDENTIALS]: {autoGeneratedLogin: 'x'},
    [ONYXKEYS.NETWORK]: {isOffline: false},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: DRINKS_TO_UNITS},
  });
  await seed();
});

describe('the session kept separate, once the shared one is over', () => {
  const waysOut: Array<[string, () => Promise<void> | void]> = [
    ['the user left', () => SharedSessionOps.leaveSharedSession(SHARED)],
    ['the host ended it', () => receive(ENDED)],
    // The same news in the other order.
    ['it was closed for everyone', () => receive([...ENDED].reverse())],
    ['the host removed the user', () => receive(out('removed'))],
    [
      'the user deleted their copy',
      () => SessionDelete.holdSessionDelete(SHARED, slice),
    ],
  ];

  it.each(waysOut)(
    'is live again with its drinks when %s',
    async (_way, goOut) => {
      const live = await watchLive();
      await goOut();
      await settle();

      expect(live.ids).toEqual([SHARED, OWN]);
      expect(await readLive()).toEqual(own);
      // The next tap reads the cache, and its drink goes to that session.
      expect(DSUtils.getDrinkingSessionData(OWN)).toEqual(own);
      mockXhr.mockClear();
      DS.addSessionEntry(OWN, {
        drinkKey: 'wine',
        drinksToUnits: DRINKS_TO_UNITS,
      });
      await goOnline();
      expect(sentOps()).toEqual([[OP.ADD_ENTRY, OWN]]);
      expect(drinkKeys(await readLive())).toEqual(['beer', 'wine']);
      live.stop();
    },
  );

  it.each(waysOut)(
    'leaves the buffer empty when there is none and %s',
    async (_way, goOut) => {
      await seed({stored: {[SHARED]: slice}});
      await goOut();
      await settle();
      expect(await readLive()).toBeUndefined();
      expect(DSUtils.getDrinkingSessionData(SHARED)).toBeUndefined();
    },
  );

  it.each(waysOut)(
    'stays finished when it was, and %s',
    async (_way, goOut) => {
      await receive([mergeSessions({[OWN]: {ongoing: false}})]);
      await goOut();
      await settle();
      expect(await readLive()).toBeUndefined();
      expect((await readStored())[OWN]?.ongoing).toBe(false);
    },
  );

  it.each([
    ['first', [...ENDED, mergeSessions({[OWN]: {ongoing: false}})]],
    ['last', [mergeSessions({[OWN]: {ongoing: false}}), ...ENDED]],
  ])(
    'stays finished when the news of both comes at once, the shared one %s',
    async (_order, updates) => {
      const live = await watchLive();
      await receive(updates);
      expect(live.ids).toEqual([SHARED, null]);
      live.stop();
    },
  );

  it('is live again when the user is the host and ends the shared one', async () => {
    await seed({shared: sharedSession(ME)});
    const live = await watchLive();
    await DS.saveDrinkingSessionData(
      ME,
      {...slice, ongoing: false, end_time: START + 9000},
      SHARED,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await settle();

    expect(sentOps()).toEqual([[OP.CLOSE, SHARED]]);
    expect(live.ids).toEqual([SHARED, OWN]);
    expect(await readLive()).toEqual(own);
    // The summary reads the shared one from here.
    expect((await readStored())[SHARED]).toMatchObject({
      ongoing: false,
      end_time: START + 9000,
      entries: slice.entries,
    });
    live.stop();
  });

  it('is live again when a full snapshot is what says so', async () => {
    const live = await watchLive();
    await DS.syncLocalLiveSessionData(
      {[OWN]: own, [SHARED]: {...slice, ongoing: false}},
      50,
    );
    await settle();
    expect(live.ids).toEqual([SHARED, OWN]);
    live.stop();
  });

  it('gives its place back when the delete of the shared one is undone', async () => {
    SessionDelete.holdSessionDelete(SHARED, slice);
    await settle();
    expect((await readLive())?.id).toBe(OWN);
    SessionDelete.undoSessionDelete();
    await settle();
    expect(await readLive()).toEqual(slice);
  });

  it("isn't rolled back by a snapshot older than its last drink", async () => {
    await Onyx.merge(ONYXKEYS.SESSION_WRITE_ACKS, {[OWN]: 60});
    await receive(ENDED);
    const before = await readLive();
    expect(before).toEqual(own);
    await DS.syncLocalLiveSessionData({[OWN]: session(OWN)}, 50);
    await DS.syncLocalLiveSessionData({}, 50);
    await settle();
    expect(await readLive()).toEqual(before);
  });
});

describe('a shared session, once the own one that was live is ended elsewhere', () => {
  /** What the sync is handed: the own one is over, the shared one is listed. */
  async function endOwnElsewhere(): Promise<void> {
    const sessions = {[OWN]: {...own, ongoing: false}, [SHARED]: slice};
    await Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: sessions});
    await DS.syncLocalLiveSessionData(sessions, 50);
    await settle();
  }

  it('is live here too when the user joined it on the other device', async () => {
    await seed({live: own});
    const live = await watchLive();
    await endOwnElsewhere();
    expect(live.ids).toEqual([OWN, SHARED]);
    expect(await readLive()).toEqual(slice);
    live.stop();
  });

  it("isn't when it is over, although the list still has it as running", async () => {
    await seed({live: own, shared: {...sharedSession(SAM), ongoing: false}});
    const live = await watchLive();
    await endOwnElsewhere();
    expect(live.ids).toEqual([OWN, null]);
    live.stop();
  });
});

describe('a drink of it still on its way when the shared one ends', () => {
  it('is in it once, as soon as it is live again', async () => {
    await joinWithUnsentDrink();
    const live = await watchLive();
    await receive(ENDED);
    // Not yet: the cached list doesn't have the drink.
    expect(live.ids).toEqual([SHARED]);

    await goOnline();
    expect(live.ids).toEqual([SHARED, OWN]);
    expect(sentOps()).toEqual([[OP.ADD_ENTRY, OWN]]);
    expect(drinkKeys(await readLive())).toEqual(['beer', 'wine']);
    expect((await readStored())[OWN]?.entries).toEqual(
      (await readLive())?.entries,
    );
    live.stop();
  });

  it("isn't when the server refuses it", async () => {
    await joinWithUnsentDrink();
    await receive(ENDED);
    mockXhr.mockImplementation(() =>
      Promise.reject(new HttpsError({message: 'No', status: '422'})),
    );
    await goOnline();
    expect(await readLive()).toEqual(own);
  });
});

describe('the session kept separate, while it is open in the edit screen', () => {
  const Screen = EditSessionScreen as unknown as React.ComponentType<{
    route: {params: {sessionId: DrinkingSessionId}};
  }>;
  const readEdited = () =>
    readOnyx<DrinkingSession>(ONYXKEYS.EDIT_SESSION_DATA);

  /** Open it the way its row does while another session is live. */
  async function openEditor(): Promise<() => Promise<void>> {
    await DS.navigateToEditSessionScreen(OWN, {...own, ongoing: false});
    const {unmount} = render(<Screen route={{params: {sessionId: OWN}}} />);
    await settle();
    return async () => {
      unmount();
      await settle();
    };
  }

  it('takes its drinks in the edit screen, and is over once saved there', async () => {
    const live = await watchLive();
    const closeEditor = await openEditor();
    await receive(ENDED);
    expect(live.ids).not.toContain(OWN);

    DS.addSessionEntry(OWN, {drinkKey: 'wine', drinksToUnits: DRINKS_TO_UNITS});
    await settle();
    expect(drinkKeys(await readEdited())).toEqual(['beer', 'wine']);
    expect(sentOps()).toEqual([]);

    const edited = await readEdited();
    if (!edited) {
      throw new Error('The edit buffer is empty');
    }
    await DS.saveDrinkingSessionData(
      ME,
      edited,
      OWN,
      ONYXKEYS.EDIT_SESSION_DATA,
      false,
    );
    await closeEditor();
    await goOnline();

    expect(sentOps().filter(([type]) => type === OP.ADD_ENTRY)).toHaveLength(1);
    expect(sentOps().map(([type]) => type)).not.toContain(OP.DELETE_ENTRY);
    const stored = (await readStored())[OWN];
    expect(stored?.ongoing).toBe(false);
    expect(drinkKeys(stored)).toEqual(['beer', 'wine']);
    expect(live.ids).toEqual([SHARED, null]);
    live.stop();
  });

  it('is live again when the edit screen is left without saving', async () => {
    const live = await watchLive();
    const closeEditor = await openEditor();
    await receive(ENDED);
    await closeEditor();
    expect(live.ids).toEqual([SHARED, OWN]);
    expect(await readLive()).toEqual(own);
    live.stop();
  });

  it('is live again too when the edit screen was left before', async () => {
    const closeEditor = await openEditor();
    await closeEditor();
    // Its copy stays behind in the edit buffer.
    expect((await readEdited())?.id).toBe(OWN);
    await receive(ENDED);
    expect(await readLive()).toEqual(own);
  });

  it('stays gone when it was deleted there', async () => {
    const live = await watchLive();
    const closeEditor = await openEditor();
    await receive(ENDED);
    SessionDelete.holdSessionDelete(OWN, own);
    await closeEditor();
    expect(live.ids).toEqual([SHARED, null]);
    live.stop();
  });

  it("isn't taken by the sync with the cached list either", async () => {
    const closeEditor = await openEditor();
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
    await settle();
    await DS.syncLocalLiveSessionData({[OWN]: own}, 50);
    await settle();
    expect(await readLive()).toBeUndefined();
    await closeEditor();
  });
});

describe('a change the server refuses, with the session kept separate live again', () => {
  /** The server's no to this op or command, and its yes to the rest. */
  function refuse(refused: string): void {
    const accept = mockXhr.getMockImplementation();
    mockXhr.mockImplementation((command: string, data: SentOp) =>
      [command, data.type].includes(refused)
        ? Promise.reject(new HttpsError({message: 'No', status: '422'}))
        : (accept?.(command, data) as Promise<unknown>),
    );
  }

  it.each([
    [
      'end',
      OP.CLOSE,
      () =>
        DS.saveDrinkingSessionData(
          ME,
          {...slice, ongoing: false, end_time: START + 9000},
          SHARED,
          ONYXKEYS.ONGOING_SESSION_DATA,
          true,
        ),
    ],
    [
      'delete',
      OP.DELETE_COPY,
      () => {
        SessionDelete.holdSessionDelete(SHARED, slice);
        SessionDelete.sendHeldSessionDelete();
      },
    ],
  ])(
    'has the shared one running again after its %s, and both with their drinks',
    async (_name, op, goOut) => {
      await seed({shared: sharedSession(ME)});
      refuse(op);
      await goOut();
      await goOnline();
      DS.addSessionEntry(OWN, {
        drinkKey: 'cocktail',
        drinksToUnits: DRINKS_TO_UNITS,
      });
      await goOnline();

      const stored = await readStored();
      expect(stored[SHARED]).toMatchObject({
        ongoing: true,
        entries: slice.entries,
      });
      // Its drinks go on to the one that is live, and to no other.
      expect((await readLive())?.id).toBe(OWN);
      expect(drinkKeys(await readLive())).toEqual(['beer', 'cocktail']);
      expect(drinkKeys(stored[OWN])).toEqual(['beer', 'cocktail']);
    },
  );

  it('has the name it had before', async () => {
    const named = {...own, name: 'Before'};
    await seed({stored: {[OWN]: named, [SHARED]: slice}});
    refuse(OP.RENAME);
    await setOffline(true);
    DS.updateSessionName(OWN, named, 'After');
    await receive(ENDED);
    // Not yet: what the server will say to the name isn't known.
    expect((await readLive())?.id).toBe(SHARED);

    await goOnline();
    expect(await readLive()).toEqual(named);
    expect((await readStored())[OWN]).toEqual(named);
  });

  it.each([
    [
      'end',
      OP.END,
      () =>
        DS.saveDrinkingSessionData(
          ME,
          {...own, ongoing: false},
          OWN,
          ONYXKEYS.EDIT_SESSION_DATA,
          false,
        ),
    ],
    [
      'delete',
      WRITE_COMMANDS.DELETE_SESSION,
      () => DS.sendSessionDelete(ME, OWN),
    ],
  ])(
    'is as it was after its own %s, and live only when the shared one is over',
    async (_name, refused, change) => {
      refuse(refused);
      await change();
      await goOnline();
      expect((await readLive())?.id).toBe(SHARED);
      expect((await readStored())[OWN]).toEqual(own);

      await receive(ENDED);
      expect(await readLive()).toEqual(own);
    },
  );
});

describe('starting a session while the leave is still on its way', () => {
  beforeEach(async () => {
    await setOffline(true);
    SharedSessionOps.leaveSharedSession(SHARED);
    await settle();
  });

  it('gives back the id of the session kept separate when it goes on with that', async () => {
    const id = await DS.startLiveDrinkingSession(
      USER,
      'Europe/Prague',
      'plus_live',
    );
    await settle();
    expect(id).toBe(OWN);
    expect((await readLive())?.id).toBe(OWN);
  });

  it('gives back the id of the new one when there is none to go on with', async () => {
    await receive([mergeSessions({[OWN]: null})]);
    const id = await DS.startLiveDrinkingSession(
      USER,
      'Europe/Prague',
      'plus_live',
    );
    await settle();
    expect([OWN, SHARED]).not.toContain(id);
    expect((await readLive())?.id).toBe(id);
  });
});

describe('the start button', () => {
  /** Whether the menu offers to go on with a session. */
  const offersOngoing = () =>
    mockShown.items.some(({label}) => label === 'startSession.ongoingSessions');
  const pressLive = async () => {
    const [live] = mockShown.items.filter(
      ({text}) => text === DSUtils.getSessionTypeTitle('live'),
    );
    act(() => {
      live.onSelected?.();
    });
    await settle();
  };

  beforeEach(async () => {
    render(<StartSessionButtonAndPopover />);
    await settle();
  });

  it('goes on with the session kept separate, and starts no second one', async () => {
    await receive(ENDED);
    expect(offersOngoing()).toBe(true);
    await pressLive();

    expect(sentOps()).toEqual([]);
    expect(Object.keys(await readStored()).sort()).toEqual([OWN, SHARED]);
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_LIVE.getRoute(OWN),
    );
  });

  it('does so too while the leave is still on its way', async () => {
    await setOffline(true);
    SharedSessionOps.leaveSharedSession(SHARED);
    await settle();
    expect(offersOngoing()).toBe(false);
    await pressLive();
    expect(await readLive()).toEqual(own);
    expect(offersOngoing()).toBe(true);

    await goOnline();
    expect(sentOps()).toEqual([[OP.LEAVE, SHARED]]);
    expect(await readLive()).toEqual(own);
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_LIVE.getRoute(OWN),
    );
  });

  it('starts one when there is none to go on with', async () => {
    await seed({stored: {[SHARED]: slice}});
    await setOffline(true);
    SharedSessionOps.leaveSharedSession(SHARED);
    await settle();
    await pressLive();
    const started = await readLive();
    expect([OWN, SHARED]).not.toContain(started?.id);
    expect(started?.ongoing).toBe(true);
  });
});
