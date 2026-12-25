/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * How often the statistics of a group are asked for, from which day on, and what
 * is left on the device (docs/group-statistics.md, 7.3 and 7.4).
 *
 * Runs on the real pipeline (hook -> action -> API -> middleware -> Onyx) with
 * only the HTTP layer stubbed, like `GroupRequests.test.ts`.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import useGroupStatistics from '@hooks/useGroupStatistics';
import {READ_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import {getPeriodOptions, getStatisticsRange} from '@libs/GroupStatistics';
import HttpUtils from '@libs/HttpUtils';
import type * as HttpUtilsModule from '@libs/HttpUtils';
import {getPeriod} from '@libs/Statistics/ledger';
import type {DayNumber} from '@libs/Statistics/ledger';
import {KEYS_TO_PRESERVE} from '@userActions/App';
import {
  isGroupStatisticsFresh,
  openGroupStatistics,
  setGroupStatisticsView,
} from '@userActions/GroupStatistics';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {GroupStatistics} from '@src/types/onyx';
import {
  buildGroup,
  buildGroupListItem,
  GROUP_ID,
  GROUP_KEY,
  ME,
} from '../utils/groupFixtures';
import {
  buildGroupStatistics,
  drinker,
  GROUP_STATISTICS_KEY,
} from '../utils/groupStatisticsFixtures';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

// What ends with a sign-out stays real.
const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => {
  const actual = jest.requireActual<typeof HttpUtilsModule>('@libs/HttpUtils');
  return {
    ...actual,
    __esModule: true,
    default: {
      ...actual.default,
      xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
        mockXhr(command, data) as Promise<unknown>,
    },
  };
});
// `HttpUtils` only signs out with it, and it brings the navigation along.
jest.mock('@userActions/Session', () => ({__esModule: true}));

let mockUserID = '';
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: mockUserID}}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: mockUserID}}}),
}));
let mockIsEnabled = true;
jest.mock('@libs/FeatureFlags', () => ({
  __esModule: true,
  isEnabled: (flag: string) => flag !== 'GROUP_STATISTICS' || mockIsEnabled,
}));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useGroupStatisticsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
let mockComeToFront = () => {};
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: (callback: () => void) => {
    mockComeToFront = callback;
  },
}));
jest.mock('@hooks/useToday', () => ({
  __esModule: true,
  default: () => Date.parse('2026-12-25T00:00:00+01:00'),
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

const STATISTICS = READ_COMMANDS.OPEN_GROUP_STATISTICS;
const FIRST_DAY = '2018-05-05';

const answer = (key?: OnyxKey, value?: unknown) => ({
  jsonCode: 200,
  onyxData: key ? [{onyxMethod: Onyx.METHOD.SET, key, value}] : [],
});

/** What the server makes of `since`: the first of its month, never this one. */
function answerFrom(since: string, floor = ''): GroupStatistics {
  const start = `${since.slice(0, 7)}-01`;
  const latest = start < '2026-11-01' ? start : '2026-11-01';
  const reached = latest > floor ? latest : floor;
  return buildGroupStatistics({
    since: reached,
    people: {
      [ME]: {
        ...drinker({'2026-12-05': 1}),
        ...(FIRST_DAY > reached ? {from: FIRST_DAY} : {}),
      },
    },
  });
}

/** How far back the server goes, if it has a limit. */
let floor = '';
let respond: (since: string) => unknown = () => undefined;
const respondWithDays = (since: string) =>
  answer(GROUP_STATISTICS_KEY, answerFrom(since, floor));
const refuse = (status: number) => () =>
  Promise.reject(new HttpsError({message: 'Nope', status: String(status)}));

/** The first day of every read so far. */
const asked = (): unknown[] =>
  mockXhr.mock.calls
    .filter(([command]) => command === STATISTICS)
    .map(([, data]) => (data as {since: string}).since);

/** Holds the answers back, and lets the test give them one by one. */
function holdAnswers(): Array<() => void> {
  const waiting: Array<() => void> = [];
  respond = since =>
    new Promise(resolve => {
      waiting.push(() => resolve(respondWithDays(since)));
    });
  return waiting;
}

/** Lets every answer that's there get through to Onyx and the hooks. */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 12; i++) {
      // eslint-disable-next-line no-await-in-loop -- one turn of the loop at a time
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });

function stored(key: OnyxKey): Promise<unknown> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}
const storedSince = async () =>
  ((await stored(GROUP_STATISTICS_KEY)) as GroupStatistics | undefined)?.since;

async function signIn(): Promise<void> {
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.GROUP_LIST]: {
      groups: {[GROUP_ID]: buildGroupListItem()},
      invites: {},
    },
    [GROUP_KEY]: buildGroup({
      shares_month: true,
      shares_statistics: 'amounts',
    }),
  });
  await settle();
}

/** The month that many back, compared with the one before. */
let offset = 0;
const getRange = (today: DayNumber) => {
  const options = getPeriodOptions({today, weekStart: 1, people: undefined});
  return getStatisticsRange(
    getPeriod('month', offset, options),
    'previous',
    options,
  );
};
const openScreen = () =>
  renderHook(() => useGroupStatistics(GROUP_ID, getRange));

let userCount = 0;

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  // The module remembers per user when it last read.
  userCount += 1;
  mockUserID = `me-${userCount}`;
  mockIsEnabled = true;
  offset = 0;
  floor = '';
  respond = respondWithDays;
  mockXhr.mockReset();
  mockXhr.mockImplementation((command: string, data: {since: string}) =>
    Promise.resolve(command === STATISTICS ? respond(data.since) : answer()),
  );
  await Onyx.clear();
  await signIn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('a visit', () => {
  it('asks once, though its answer changes the screen', async () => {
    const first = openScreen();
    const second = openScreen();
    await settle();
    expect(asked()).toEqual(['2026-10-01']);
    [first, second].forEach(({result}) => {
      expect(result.current).toMatchObject({isCovered: true, isLoading: false});
      expect(result.current.statistics?.since).toBe('2026-10-01');
    });
  });

  it('asks again only after ten minutes', async () => {
    openScreen();
    await settle();
    act(() => mockComeToFront());
    await settle();
    expect(asked()).toHaveLength(1);

    const later = Date.now() + CONST.GROUP.STATISTICS_REFRESH_INTERVAL;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    act(() => mockComeToFront());
    await settle();
    expect(asked()).toHaveLength(2);
  });

  it('asks for nothing with the flag off', async () => {
    mockIsEnabled = false;
    openScreen();
    await settle();
    await openGroupStatistics(GROUP_ID, '2026-10-01');
    expect(asked()).toEqual([]);
  });

  it('is fresh for the user who read it, as far back as it was asked for', async () => {
    expect(isGroupStatisticsFresh(GROUP_ID)).toBe(false);
    await openGroupStatistics(GROUP_ID, '2026-10-01');
    expect(isGroupStatisticsFresh(GROUP_ID)).toBe(true);
    expect(isGroupStatisticsFresh(GROUP_ID, '2026-10-31')).toBe(true);
    expect(isGroupStatisticsFresh(GROUP_ID, '2026-09-30')).toBe(false);
    mockUserID = 'somebody-else';
    expect(isGroupStatisticsFresh(GROUP_ID)).toBe(false);
  });
});

describe('going back in time', () => {
  it('has the next month there before it is on screen', async () => {
    const {result, rerender} = openScreen();
    await settle();
    for (let step = 0; step < 6; step++) {
      offset -= 1;
      rerender({});
      expect(result.current.isCovered).toBe(true);
      // eslint-disable-next-line no-await-in-loop -- a person taps one at a time
      await settle();
    }
    // Two steps had their days already: an answer begins on the 1st of a month.
    expect(asked()).toEqual([
      '2026-10-01',
      '2026-08-31',
      '2026-07-01',
      '2026-05-31',
      '2026-03-31',
    ]);
  });

  it('asks for nothing more once everybody has begun', async () => {
    offset = -110;
    const {result, rerender} = openScreen();
    await settle();
    expect(result.current.statistics?.people[ME].from).toBe(FIRST_DAY);
    const before = asked().length;
    offset = -150;
    rerender({});
    await settle();
    expect(asked()).toHaveLength(before);
    expect(result.current).toMatchObject({isCovered: true, isLoading: false});
  });

  it('never leaves less on the device than it had', async () => {
    offset = -6;
    const {rerender} = openScreen();
    await settle();
    const deepest = await storedSince();
    offset = 0;
    rerender({});
    const later = Date.now() + CONST.GROUP.STATISTICS_REFRESH_INTERVAL;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    act(() => mockComeToFront());
    await settle();
    expect(asked()).toHaveLength(2);
    expect(await storedSince()).toBe(deepest);
  });

  it('is one read more for whoever wants older days than the one on its way', async () => {
    const waiting = holdAnswers();
    const reads = [
      openGroupStatistics(GROUP_ID, '2026-10-01'),
      openGroupStatistics(GROUP_ID, '2026-11-15'),
      openGroupStatistics(GROUP_ID, '2026-08-01'),
      openGroupStatistics(GROUP_ID, '2026-03-01'),
      openGroupStatistics(GROUP_ID, '2026-06-01'),
    ];
    await settle();
    expect(asked()).toEqual(['2026-10-01']);

    waiting[0]();
    await settle();
    expect(asked()).toEqual(['2026-10-01', '2026-03-01']);
    waiting[1]();
    await Promise.all(reads);
    await settle();
    expect(asked()).toHaveLength(2);
    expect(await storedSince()).toBe('2026-03-01');
  });

  it('reads the older days also when the read before them failed', async () => {
    let fail = () => {};
    respond = () =>
      new Promise((_, reject) => {
        fail = () => reject(new HttpsError({message: 'Nope', status: '500'}));
      });
    const first = openGroupStatistics(GROUP_ID, '2026-10-01');
    const older = openGroupStatistics(GROUP_ID, '2026-08-01');
    await settle();
    respond = respondWithDays;
    fail();
    await expect(first).rejects.toThrow();
    await expect(older).resolves.toBeUndefined();
    expect(asked()).toEqual(['2026-10-01', '2026-08-01']);
  });
});

describe('no loop', () => {
  it('comes of a server that does not go back that far', async () => {
    floor = '2026-11-01';
    const {result, rerender} = openScreen();
    await settle();
    expect(asked()).toEqual(['2026-10-01']);
    expect(result.current).toMatchObject({
      isCovered: false,
      isLoading: false,
      errorKind: 'unknown',
    });
    act(() => mockComeToFront());
    rerender({});
    await settle();
    expect(asked()).toHaveLength(1);

    offset = -1;
    rerender({});
    await settle();
    expect(asked()).toHaveLength(2);
    expect(result.current.isLoading).toBe(false);
  });

  it.each([
    [500, 'unknown'],
    [429, 'rate_limited'],
    [409, 'conflict'],
  ])('comes of a server that keeps saying %d', async (status, errorKind) => {
    respond = refuse(status);
    const {result, rerender} = openScreen();
    await settle();
    rerender({});
    await settle();
    expect(asked()).toHaveLength(1);
    expect(result.current).toMatchObject({errorKind, isLoading: false});

    respond = respondWithDays;
    await act(() => result.current.refresh());
    await settle();
    expect(asked()).toHaveLength(2);
    expect(result.current).toMatchObject({
      errorKind: undefined,
      isCovered: true,
    });
  });

  it('comes of an answer with nothing in it, and it is a failure', async () => {
    respond = () => answer();
    const {result} = openScreen();
    await settle();
    expect(asked()).toHaveLength(1);
    expect(result.current).toMatchObject({
      errorKind: 'unknown',
      isLoading: false,
    });
  });
});

describe('a row that goes away', () => {
  it('is asked about at once', async () => {
    const {result} = openScreen();
    await settle();
    await Onyx.set(GROUP_STATISTICS_KEY, null);
    await settle();
    expect(asked()).toHaveLength(2);
    expect(result.current.isCovered).toBe(true);
  });

  it('does not come back with an answer that was on its way', async () => {
    await Onyx.set(GROUP_STATISTICS_KEY, buildGroupStatistics());
    const waiting = holdAnswers();
    const {result} = openScreen();
    await settle();
    expect(asked()).toHaveLength(1);

    await Onyx.set(GROUP_STATISTICS_KEY, null);
    await settle();
    expect(asked()).toHaveLength(1);
    waiting[0]();
    await settle();
    expect(asked()).toEqual(['2026-10-01', '2026-10-01']);
    waiting[1]();
    await settle();
    expect(asked()).toHaveLength(2);
    expect(result.current).toMatchObject({isCovered: true, isLoading: false});
  });
});

it('gives up at a sign-out, and asks for nobody who is gone', async () => {
  const waiting = holdAnswers();
  const reads = [
    openGroupStatistics(GROUP_ID, '2026-10-01'),
    openGroupStatistics(GROUP_ID, '2026-08-01'),
  ];
  const outcomes = Promise.allSettled(reads);
  await settle();
  mockUserID = 'somebody-else';
  HttpUtils.cancelPendingRequests();
  waiting[0]();
  await settle();
  expect((await outcomes).map(({status}) => status)).toEqual([
    'rejected',
    'fulfilled',
  ]);
  expect(asked()).toHaveLength(1);
  expect(isGroupStatisticsFresh(GROUP_ID)).toBe(false);
});

it('remembers what the user looked at, until they sign out', async () => {
  setGroupStatisticsView({kind: 'year'});
  setGroupStatisticsView({figure: 'units'});
  expect(await stored(ONYXKEYS.GROUP_STATISTICS_VIEW)).toEqual({
    kind: 'year',
    figure: 'units',
  });
  expect(mockXhr).not.toHaveBeenCalled();
  expect(KEYS_TO_PRESERVE).not.toContain(ONYXKEYS.GROUP_STATISTICS_VIEW);
});
