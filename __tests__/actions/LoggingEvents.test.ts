/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model the local buffers */

/**
 * The three `logging_*` product events, counted from the real session actions
 * (docs/experiments.md §3.1): one session opened, one first drink and one end,
 * whatever else somebody does to the session in between. And the other way
 * round: a counter that fails must never cost anybody a drink.
 *
 * Runs for schema 2 sessions and for legacy ones, which add drinks on a path of
 * their own. Only HTTP and the event buffer are stubbed.
 */
import type {User} from 'firebase/auth';
import Onyx from 'react-native-onyx';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: () => Promise.resolve({jsonCode: 200, onyxData: []}),
    cancelPendingRequests: jest.fn(),
  },
}));

let mockFlags: Record<string, boolean> = {};
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) => !!mockFlags[flag],
  getAccountID: () => 'uid-A',
}));

const mockLog = jest.fn<void, [string, Record<string, unknown>]>();
jest.mock('@libs/ProductEvents/EventBuffer', () => ({
  isOff: () => false,
  isOn: () => false,
  getPeriod: () => 0,
  log: (name: string, props: Record<string, unknown>) => mockLog(name, props),
}));

const UID = 'uid-A';
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'uid-A'}}),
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

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({
  translateLocal: (key: string) => key,
  translate: (_locale: string, key: string) => key,
}));

jest.mock('react-native/Libraries/Interaction/InteractionManager', () => ({
  runAfterInteractions: (task: () => void) => {
    task();
    return {cancel: () => {}};
  },
}));

jest.setTimeout(30000);

/** A session that has its id, as one that was just opened does. */
type OpenSession = DrinkingSession & {id: string};

const USER = {uid: UID} as unknown as User;
const DRINKS_TO_UNITS = {
  small_beer: 0.5,
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0.5,
  wine: 1,
};

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 1);
    });
  }
}

/** The events so far, without the seconds, which depend on the machine. */
function counted(): Array<[string, unknown, unknown?]> {
  return mockLog.mock.calls.map(([name, {mode, outcome}]) =>
    outcome ? [name, mode, outcome] : [name, mode],
  );
}

function change(
  session: OpenSession,
  action: 'ADD' | 'REMOVE',
  amount = 1,
): number | undefined {
  return DS.updateDrinks(
    session.id,
    'beer',
    amount,
    CONST.DRINKS.ACTIONS[action],
    DRINKS_TO_UNITS,
  );
}

function read(session: OpenSession): DrinkingSession {
  const current = DSUtils.getDrinkingSessionData(session.id);
  if (!current) {
    throw new Error('The session is gone');
  }
  return current;
}

function withID(session: DrinkingSession | undefined): OpenSession {
  if (!session?.id) {
    throw new Error('No session was opened');
  }
  return {...session, id: session.id};
}

async function startLive(): Promise<OpenSession> {
  await DS.startLiveDrinkingSession(USER, 'Europe/Prague', 'plus_live');
  await settle();
  const session = await new Promise<DrinkingSession | undefined>(resolve => {
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
  return withID(session);
}

async function openPast(): Promise<OpenSession> {
  const session = await DS.getNewSessionToEdit(
    USER,
    new Date(),
    'Europe/Prague',
    'plus_edit',
  );
  await settle();
  return withID(session);
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockLog.mockReset();
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: DRINKS_TO_UNITS},
  });
  await settle();
});

describe.each([
  ['schema 2', {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true}],
  ['legacy', {}],
])('a %s session', (_, flags) => {
  beforeEach(() => {
    mockFlags = flags;
  });

  it('counts a live session from opening to saving', async () => {
    const session = await startLive();
    expect(counted()).toEqual([['logging_opened', 'live']]);

    change(session, 'ADD');
    change(session, 'ADD', 3);
    await settle();
    await DS.saveDrinkingSessionData(
      UID,
      {...read(session), ongoing: false},
      session.id,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

    expect(counted()).toEqual([
      ['logging_opened', 'live'],
      ['logging_first_drink', 'live'],
      ['logging_finished', 'live', 'saved'],
    ]);
  });

  it('counts the first drink once through removing and adding again', async () => {
    const session = await startLive();
    change(session, 'ADD');
    await settle();
    change(session, 'REMOVE');
    await settle();
    change(session, 'ADD');
    await settle();

    expect(counted().slice(1)).toEqual([['logging_first_drink', 'live']]);
  });

  it('counts a past session, and saving it again later as nothing', async () => {
    const session = await openPast();
    change(session, 'ADD');
    await settle();
    const save = () =>
      DS.saveDrinkingSessionData(
        UID,
        {...session, note: 'changed'},
        session.id,
        ONYXKEYS.EDIT_SESSION_DATA,
      );
    await save();
    await save();

    expect(counted()).toEqual([
      ['logging_opened', 'past'],
      ['logging_first_drink', 'past'],
      ['logging_finished', 'past', 'saved'],
    ]);
  });

  it('counts one thrown away', async () => {
    const session = await startLive();
    await DS.removeDrinkingSessionData(
      UID,
      session.id,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    expect(counted()).toEqual([
      ['logging_opened', 'live'],
      ['logging_finished', 'live', 'discarded'],
    ]);
  });

  it('counts nothing for a draft made without opening the editor', async () => {
    await DS.getNewSessionToEdit(
      USER,
      new Date(),
      'Europe/Prague',
      'late_drinks',
      false,
    );
    expect(counted()).toEqual([]);
  });

  it('keeps every drink when the counter throws', async () => {
    mockLog.mockImplementation(() => {
      throw new Error('out of order');
    });
    const session = await startLive();
    expect(change(session, 'ADD')).toEqual(expect.any(Number));
    expect(change(session, 'ADD', 2)).toEqual(expect.any(Number));
    await settle();
    expect(DSUtils.calculateTotalUnits(read(session), DRINKS_TO_UNITS)).toBe(3);

    await DS.saveDrinkingSessionData(
      UID,
      {...read(session), ongoing: false},
      session.id,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    expect(mockLog).toHaveBeenCalledTimes(3);
  });
});

describe('a schema 2 entry', () => {
  it('is no first drink when it is edited, removed or put back', async () => {
    mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
    const session = await startLive();
    change(session, 'ADD');
    await settle();
    const [entryId] = Object.keys(read(session).entries ?? {});
    DS.editSessionEntry(session.id, entryId, {count: 4});
    await settle();
    DS.removeSessionEntry(session.id, entryId);
    await settle();
    // What the undo row does.
    DS.addSessionEntry(session.id, {
      drinkKey: 'beer',
      amount: 4,
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    expect(DSUtils.calculateTotalUnits(read(session), DRINKS_TO_UNITS)).toBe(4);

    expect(counted().slice(1)).toEqual([['logging_first_drink', 'live']]);
  });
});
