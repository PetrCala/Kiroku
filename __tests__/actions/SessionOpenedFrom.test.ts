/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * `opened_from` on a session (docs/home-day-menu.md, 3): what made it, in one
 * word, and only with the person's yes. Through the real write pipeline, with
 * the HTTP layer stubbed. The word of each button is in that button's tests, a
 * join's in `JoinedSession.test.ts`.
 */
import type {User} from 'firebase/auth';
import Onyx from 'react-native-onyx';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as DS from '@userActions/DrinkingSession';
import {saveLateDrinks} from '@userActions/LateDrinks';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';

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

let mockAreOpsOn = true;
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) =>
    flag === 'SESSION_OPS' ? mockAreOpsOn : flag === 'SESSIONS_V2_SCHEMA',
}));

/** Whether the person said yes, known for sure. */
let mockHasYes = true;
jest.mock('@libs/ProductEvents/EventBuffer', () => ({
  isOn: () => mockHasYes,
  isOff: () => !mockHasYes,
  getPeriod: () => 0,
  log: jest.fn(),
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));
jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual<Record<string, unknown>>(
    '@react-native-community/netinfo/jest/netinfo-mock',
  ),
);
jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));
jest.mock('@libs/Localize', () => ({
  translateLocal: (key: string) => key,
  translate: (_locale: string, key: string) => key,
}));

const ME = 'me';
const USER = {uid: ME} as User;
const ZONE = 'Europe/Prague';
const NOON = Date.parse('2026-12-27T12:00:00+01:00');
const {START, RENAME, ADD_ENTRY} = CONST.SESSION_OP.TYPE;
const {UPDATE_SESSION, SESSION_OP} = WRITE_COMMANDS;

const beer = {
  ts: NOON,
  key: 'beer' as const,
  count: 1,
  source: CONST.SESSION.ENTRY_SOURCE.PHONE,
};
const entry = {...beer, author_uid: ME, target_uid: ME, created_at: NOON};

async function settle(): Promise<void> {
  await new Promise<void>(resolve => {
    setTimeout(resolve, 30);
  });
}

/** What went out with a command, in order. */
const sent = (command: string) =>
  mockXhr.mock.calls
    .filter(([name]) => name === command)
    .map(([, data]: [string, Record<string, unknown>]) => data);
const sentOps = () =>
  sent(SESSION_OP) as Array<{type: string; payload: Record<string, unknown>}>;

/** The new session as it went out: in its `start`, or whole. */
function sentSession(): unknown {
  return mockAreOpsOn
    ? sentOps().find(({type}) => type === START)?.payload
    : sent(UPDATE_SESSION).at(0)?.session;
}

async function save(session: DrinkingSession): Promise<void> {
  const {id = '', ...data} = session;
  await DS.saveDrinkingSessionData(
    ME,
    data,
    id,
    ONYXKEYS.EDIT_SESSION_DATA,
    false,
  );
  await settle();
}

const startLive = async () => {
  await DS.startLiveDrinkingSession(USER, ZONE, 'plus_today');
  await settle();
};
const savePast = async () => {
  const draft = await DS.getNewSessionToEdit(
    USER,
    new Date(NOON),
    ZONE,
    'plus_yesterday',
  );
  await save({...draft, entries: {e1: entry}});
  return draft;
};
let offers = 0;
const keepLateDrinks = async () => {
  // An offer is answered once.
  offers += 1;
  await saveLateDrinks({
    sessionId: 'shared',
    opIds: [`op-${offers}`],
    drinks: [beer],
  });
  await settle();
};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockAreOpsOn = true;
  mockHasYes = true;
  mockXhr.mockReset();
  mockXhr.mockResolvedValue({jsonCode: 200, onyxData: []});
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: {beer: 1}},
  });
  await settle();
});

describe.each([
  {path: 'a live session', make: startLive, word: 'plus_today'},
  {path: 'a past session', make: savePast, word: 'plus_yesterday'},
  {
    path: 'drinks that came too late',
    make: keepLateDrinks,
    word: 'late_drinks',
  },
])('$path', ({make, word}) => {
  it.each([{areOpsOn: true}, {areOpsOn: false}])(
    'goes out with the word after a yes, ops on: $areOpsOn',
    async ({areOpsOn}) => {
      mockAreOpsOn = areOpsOn;
      await make();
      expect(sentSession()).toHaveProperty('opened_from', word);
    },
  );

  it.each([{areOpsOn: true}, {areOpsOn: false}])(
    'goes out without even the key otherwise, ops on: $areOpsOn',
    async ({areOpsOn}) => {
      mockAreOpsOn = areOpsOn;
      mockHasYes = false;
      await make();
      expect(sentSession()).toBeDefined();
      expect(sentSession()).not.toHaveProperty('opened_from');
    },
  );
});

it('leaves the key out of what the device holds without a yes', async () => {
  mockHasYes = false;
  const id = await DS.startLiveDrinkingSession(USER, ZONE, 'plus_today');
  await settle();
  const live = DSUtils.getDrinkingSessionData(id);
  expect(live?.id).toBe(id);
  expect(live).not.toHaveProperty('opened_from');
  expect(
    await DS.getNewSessionToEdit(USER, new Date(NOON), ZONE, 'calendar_tap'),
  ).not.toHaveProperty('opened_from');
});

describe('changing a session later', () => {
  it('keeps the word and sends only what changed', async () => {
    const draft = await savePast();
    const stored = {...draft, entries: {e1: entry}};
    await Onyx.multiSet({
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: {[draft.id ?? '']: stored}},
    });
    mockXhr.mockClear();
    // The yes was taken back since. What is stored stays as it is.
    mockHasYes = false;

    await DS.navigateToEditSessionScreen(draft.id, stored);
    await settle();
    await DS.updateSessionDate(
      draft.id ?? '',
      stored,
      '2026-12-26' as DateString,
    );
    await settle();
    const moved = DSUtils.getDrinkingSessionData(draft.id);
    expect(moved?.opened_from).toBe('plus_yesterday');

    await save({
      ...stored,
      name: 'Birthday',
      entries: {e1: entry, e2: {...entry, ts: NOON + 1}},
    });
    expect(sentOps().map(({type}) => type)).toEqual([RENAME, ADD_ENTRY]);
    sentOps().forEach(({payload}) =>
      expect(payload).not.toHaveProperty('opened_from'),
    );
  });

  it('keeps it in a session that goes out whole again', async () => {
    mockAreOpsOn = false;
    const draft = await savePast();
    mockXhr.mockClear();
    mockHasYes = false;
    await save({...draft, note: 'changed', entries: {e1: entry}});
    expect(sentSession()).toMatchObject({
      note: 'changed',
      opened_from: 'plus_yesterday',
    });
  });

  it('sends nothing for the word alone', async () => {
    const draft = await savePast();
    const stored = {...draft, entries: {e1: entry}};
    await Onyx.multiSet({
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: {[draft.id ?? '']: stored}},
    });
    await settle();
    mockXhr.mockClear();
    await save({...stored, opened_from: undefined});
    await save({...stored, opened_from: 'calendar_hold'});
    expect(sentOps()).toEqual([]);
  });
});
