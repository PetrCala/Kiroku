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
import {getGroupErrorKind} from '@userActions/Group';
import {
  isGroupStatisticsFresh,
  openGroupStatistics,
  setGroupStatisticsView,
} from '@userActions/GroupStatistics';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {GroupStatistics, GroupStatisticsPeriodKind} from '@src/types/onyx';
import {
  buildGroup,
  buildGroupListItem,
  GROUP_ID,
  GROUP_KEY,
  KUBA,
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
const refuse =
  (status: number, data: Record<string, unknown> = {}) =>
  () =>
    Promise.reject(
      new HttpsError({message: 'Nope', status: String(status), data}),
    );
const refuseSharing = refuse(409, {reason: 'not_sharing'});

/** An answer from before Kuba stopped. */
const withKuba = buildGroupStatistics({
  people: {
    [ME]: drinker({'2026-12-05': 1}),
    [KUBA]: drinker({'2026-12-06': 9}),
  },
});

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

/** The period that many back, compared with the one before. */
let kind: GroupStatisticsPeriodKind = 'month';
let offset = 0;
const getRange = (today: DayNumber) => {
  const options = getPeriodOptions({today, weekStart: 1, people: undefined});
  return getStatisticsRange(
    getPeriod(kind, offset, options),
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
  kind = 'month';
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
  it('has the next month there before it is on screen, at two more reads a year', async () => {
    const {result, rerender} = openScreen();
    await settle();
    for (let step = 0; step < 12; step++) {
      offset -= 1;
      rerender({});
      expect(result.current.isCovered).toBe(true);
      // eslint-disable-next-line no-await-in-loop -- a person taps one at a time
      await settle();
    }
    expect(asked()).toEqual(['2026-10-01', '2026-01-01', '2025-01-01']);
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

  it('asks for no more than the period on screen once that is a later one', async () => {
    kind = 'year';
    const {result, rerender} = openScreen();
    await settle();
    kind = 'month';
    rerender({});
    await settle();
    expect(asked()).toEqual(['2024-01-01']);

    const start = Date.now();
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(start + CONST.GROUP.STATISTICS_REFRESH_INTERVAL);
    act(() => mockComeToFront());
    await settle();
    expect(asked()).toEqual(['2024-01-01', '2026-10-01']);
    expect(await storedSince()).toBe('2026-10-01');
    expect(result.current).toMatchObject({isCovered: true, isLoading: false});

    // The year is read again for somebody who goes back to it, and only then.
    kind = 'year';
    rerender({});
    expect(result.current).toMatchObject({isCovered: false, isLoading: true});
    await settle();
    expect(asked()).toEqual(['2024-01-01', '2026-10-01', '2024-01-01']);
    expect(result.current).toMatchObject({isCovered: true, isLoading: false});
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
    // What came is short. It tries for the rest of the year when the screen sees
    // that before the read is noted as done, and not when it's the other way
    // round. Either way that's it.
    const tried = asked();
    const both = ['2026-10-01', '2026-01-01'];
    expect(tried).toEqual(both.slice(0, Math.max(1, tried.length)));
    const noMore = {
      isCovered: false,
      isLoading: false,
      errorKind: 'unknown',
    };
    expect(result.current).toMatchObject(noMore);
    act(() => mockComeToFront());
    rerender({});
    await settle();
    expect(asked()).toEqual(tried);

    // The rest of that year is asked for once at the most.
    offset = -3;
    rerender({});
    await settle();
    expect(asked()).toEqual(both);
    expect(result.current).toMatchObject(noMore);

    offset = -12;
    rerender({});
    await settle();
    expect(asked()).toEqual(['2026-10-01', '2026-01-01', '2025-01-01']);
    expect(result.current).toMatchObject(noMore);
  });

  it('comes of opening the screen again on days the server does not have', async () => {
    floor = '2026-11-01';
    const first = openScreen();
    await settle();
    first.unmount();
    const before = asked().length;
    const {result} = openScreen();
    await settle();
    expect(asked()).toHaveLength(before);
    // Nothing is on its way, so there's nothing to wait for.
    expect(result.current).toMatchObject({
      isCovered: false,
      isLoading: false,
      errorKind: 'unknown',
    });

    floor = '';
    await act(() => result.current.refresh());
    await settle();
    expect(asked()).toHaveLength(before + 1);
    expect(result.current).toMatchObject({
      isCovered: true,
      errorKind: undefined,
    });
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

  /** Kuba's days are on the device, and on their way once more. */
  async function readWhileKubaIsThere() {
    await openGroupStatistics(GROUP_ID, '2026-10-01');
    await Onyx.set(GROUP_STATISTICS_KEY, withKuba);
    let land = () => {};
    respond = () =>
      new Promise(resolve => {
        land = () => resolve(answer(GROUP_STATISTICS_KEY, withKuba));
      });
    const read = openGroupStatistics(GROUP_ID, '2026-08-01');
    const outcome = read.then(
      () => undefined,
      (error: unknown) => getGroupErrorKind(error),
    );
    await settle();
    return {land: () => land(), outcome};
  }

  it('is not on the device again once the user has stopped', async () => {
    const {land, outcome} = await readWhileKubaIsThere();
    await Onyx.multiSet({
      [GROUP_STATISTICS_KEY]: null,
      [GROUP_KEY]: buildGroup({shares_month: false}),
    });
    respond = refuseSharing;
    land();
    expect(await outcome).toBe('not_sharing');
    await settle();
    expect(await stored(GROUP_STATISTICS_KEY)).toBeUndefined();
  });

  it('is not on the device again when the second read fails', async () => {
    const {land, outcome} = await readWhileKubaIsThere();
    await Onyx.set(GROUP_STATISTICS_KEY, null);
    respond = refuse(500);
    land();
    expect(await outcome).toBe('unknown');
    await settle();
    expect(await stored(GROUP_STATISTICS_KEY)).toBeUndefined();
    expect(isGroupStatisticsFresh(GROUP_ID)).toBe(false);

    respond = respondWithDays;
    const before = asked().length;
    const {result} = openScreen();
    await settle();
    expect(asked()).toHaveLength(before + 1);
    expect(result.current.isCovered).toBe(true);
  });

  it('is gone before the second read is answered', async () => {
    const {land, outcome} = await readWhileKubaIsThere();
    await Onyx.set(GROUP_STATISTICS_KEY, null);
    const waiting = holdAnswers();
    land();
    await settle();
    expect(asked()).toHaveLength(3);
    expect(await stored(GROUP_STATISTICS_KEY)).toBeUndefined();

    // Taking it away here isn't taken for one more removal.
    waiting[0]();
    expect(await outcome).toBeUndefined();
    await settle();
    expect(asked()).toHaveLength(3);
    expect(await storedSince()).toBe('2026-08-01');
  });

  it('takes nothing away from another group', async () => {
    const other =
      `${ONYXKEYS.COLLECTION.GROUP_STATISTICS}-Nother0000000000000` as const;
    await Onyx.set(other, withKuba);
    const {land, outcome} = await readWhileKubaIsThere();
    await Onyx.set(other, null);
    land();
    expect(await outcome).toBeUndefined();
    expect(asked()).toHaveLength(2);
    expect(await stored(GROUP_STATISTICS_KEY)).toEqual(withKuba);
  });
});

describe('a server that says the user does not compare', () => {
  it('leaves nobody on screen or on the device', async () => {
    const {result} = openScreen();
    await settle();
    expect(result.current.isCovered).toBe(true);

    respond = refuseSharing;
    await act(() => result.current.refresh());
    await settle();
    expect(result.current).toMatchObject({
      statistics: undefined,
      isCovered: false,
      isLoading: false,
      errorKind: 'not_sharing',
    });
    expect(await stored(GROUP_STATISTICS_KEY)).toBeUndefined();
    expect(isGroupStatisticsFresh(GROUP_ID)).toBe(false);
    // The visit, the refresh, and once more because the days are gone.
    expect(asked()).toHaveLength(3);
  });

  it('is the only one that does: another failure takes nothing away', async () => {
    const {result} = openScreen();
    await settle();
    respond = refuse(409);
    await act(() => result.current.refresh());
    await settle();
    // They came a moment ago, so there's nothing newer to miss.
    expect(result.current).toMatchObject({
      isCovered: true,
      errorKind: undefined,
    });
    expect(await storedSince()).toBe('2026-10-01');

    const later = Date.now() + CONST.GROUP.STATISTICS_REFRESH_INTERVAL;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    await act(() => result.current.refresh());
    await settle();
    expect(result.current).toMatchObject({
      isCovered: true,
      errorKind: 'conflict',
    });
    expect(await storedSince()).toBe('2026-10-01');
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
