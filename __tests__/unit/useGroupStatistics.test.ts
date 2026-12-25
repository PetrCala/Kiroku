/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * When the statistics of a group are asked for, and what the screen is told
 * (docs/group-statistics.md, 4.6 and 7). How often that is with real answers is
 * in `actions/GroupStatisticsRequests.test.ts`.
 */
import {act, renderHook} from '@testing-library/react-native';
import useGroupStatistics from '@hooks/useGroupStatistics';
import type {StatisticsRange} from '@libs/GroupStatistics';
import {toDayKey, toDayNumber} from '@libs/Statistics/ledger';
import type {DayNumber} from '@libs/Statistics/ledger';
import * as GroupStatisticsActions from '@userActions/GroupStatistics';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Group, GroupStatistics} from '@src/types/onyx';
import {
  buildGroup,
  buildGroupListItem,
  GROUP_ID,
  GROUP_KEY,
} from '../utils/groupFixtures';
import {
  buildGroupStatistics,
  GROUP_STATISTICS_KEY,
} from '../utils/groupStatisticsFixtures';

let mockIsOffline = false;
let mockIsFocused = true;
let mockIsEnabled = true;
let mockTimezone = 'Europe/Prague';
let mockToday = 0;
let mockStore: Record<string, unknown> = {};
let mockStatus = 'loaded';

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockStore[key], {status: mockStatus}],
  };
});
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsFocused,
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
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({timezone: {selected: mockTimezone}}),
}));
jest.mock('@hooks/useToday', () => ({
  __esModule: true,
  default: () => mockToday,
}));
let mockComeToFront = () => {};
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: (callback: () => void) => {
    mockComeToFront = callback;
  },
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  getGroupErrorKind: (error: {kind: string}) => error.kind,
}));
jest.mock('@userActions/GroupStatistics', () => ({
  __esModule: true,
  openGroupStatistics: jest.fn(),
  isGroupStatisticsFresh: jest.fn(),
}));

const mockedOpen = jest.mocked(GroupStatisticsActions.openGroupStatistics);
const mockedIsFresh = jest.mocked(
  GroupStatisticsActions.isGroupStatisticsFresh,
);

function hold(
  statistics: GroupStatistics | undefined = buildGroupStatistics(),
  group: Partial<Group> = {},
): void {
  mockStore = {
    [GROUP_KEY]: buildGroup({
      shares_month: true,
      shares_statistics: 'amounts',
      ...group,
    }),
    [GROUP_STATISTICS_KEY]: statistics,
    [ONYXKEYS.GROUP_LIST]: {
      groups: {[GROUP_ID]: buildGroupListItem()},
      invites: {},
    },
  };
}
const holdNothing = () => {
  hold();
  delete mockStore[GROUP_STATISTICS_KEY];
};

/** What the screen needs, and what it wants besides. */
let needed = '2026-10-31';
let wanted = '2026-10-01';
const getRange = jest.fn<StatisticsRange, [today: DayNumber]>(() => ({
  needed: toDayNumber(needed),
  wanted: toDayNumber(wanted),
}));

let groupID = GROUP_ID;

async function render() {
  const hook = renderHook(() => useGroupStatistics(groupID, getRange));
  await act(async () => {});
  return {
    ...hook,
    look: async () => {
      hook.rerender({});
      await act(async () => {});
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockIsOffline = false;
  mockIsFocused = true;
  mockIsEnabled = true;
  mockTimezone = 'Europe/Prague';
  mockToday = Date.parse('2026-12-25T00:00:00+01:00');
  mockStatus = 'loaded';
  needed = '2026-10-31';
  wanted = '2026-10-01';
  groupID = GROUP_ID;
  mockedOpen.mockResolvedValue(undefined);
  mockedIsFresh.mockReturnValue(false);
  hold();
});

describe('useGroupStatistics', () => {
  it.each<[string, () => void]>([
    [
      'only compares their month',
      () => hold(undefined, {shares_statistics: undefined}),
    ],
    ['has the flag off', () => (mockIsEnabled = false)],
  ])('neither reads nor shows anything to somebody who %s', async (_, set) => {
    set();
    const {result} = await render();
    expect(result.current).toMatchObject({
      isSharing: false,
      statistics: undefined,
      isLoading: false,
      errorKind: undefined,
    });
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it('waits for what the device holds before it asks', async () => {
    mockStatus = 'loading';
    const {look} = await render();
    expect(mockedOpen).not.toHaveBeenCalled();
    mockStatus = 'loaded';
    await look();
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('counts up to the day the answer says, and up to yesterday without one', async () => {
    const {result, look} = await render();
    expect(toDayKey(result.current.today)).toBe('2026-12-24');
    hold(buildGroupStatistics({until: '2026-12-20'}));
    await look();
    expect(toDayKey(result.current.today)).toBe('2026-12-20');
    expect(getRange).toHaveBeenLastCalledWith(toDayNumber('2026-12-20'));

    holdNothing();
    await look();
    expect(toDayKey(result.current.today)).toBe('2026-12-24');
    // The device is ahead of the zone the user lives in.
    mockToday = Date.parse('2026-12-25T00:00:00+09:00');
    await look();
    expect(toDayKey(result.current.today)).toBe('2026-12-23');
  });

  it('reads on a visit from the day it wants, unless that was a moment ago', async () => {
    const {result, look} = await render();
    expect(result.current).toMatchObject({isCovered: true, isLoading: false});
    expect(mockedOpen.mock.calls).toEqual([[GROUP_ID, '2026-10-01']]);

    mockedIsFresh.mockReturnValue(true);
    mockIsFocused = false;
    await look();
    mockIsFocused = true;
    await look();
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('reads when the app comes to the front, unless it is fresh or not on screen', async () => {
    const {look} = await render();
    mockedIsFresh.mockReturnValue(true);
    act(() => mockComeToFront());
    expect(mockedOpen).toHaveBeenCalledTimes(1);

    mockedIsFresh.mockReturnValue(false);
    act(() => mockComeToFront());
    await act(async () => {});
    expect(mockedOpen).toHaveBeenCalledTimes(2);

    mockIsFocused = false;
    await look();
    act(() => mockComeToFront());
    expect(mockedOpen).toHaveBeenCalledTimes(2);
  });

  it('reads at once when the server took it away', async () => {
    mockedIsFresh.mockReturnValue(true);
    const {result, look} = await render();
    expect(mockedOpen).not.toHaveBeenCalled();
    holdNothing();
    mockedOpen.mockReturnValue(new Promise(() => {}));
    await look();
    expect(mockedOpen).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({isCovered: false, isLoading: true});
  });

  it('reads older days ahead of time, and waits only for those on screen', async () => {
    // Fresh as far as it goes, and never asked for more.
    mockedIsFresh.mockImplementation((_, since) => since === undefined);
    const {result, look} = await render();
    expect(mockedOpen).not.toHaveBeenCalled();

    needed = '2026-10-01';
    wanted = '2026-08-31';
    mockedOpen.mockReturnValue(new Promise(() => {}));
    await look();
    // With the rest of that year, for whoever goes on.
    expect(mockedOpen.mock.calls).toEqual([[GROUP_ID, '2026-01-01']]);
    expect(result.current).toMatchObject({isCovered: true, isLoading: false});

    needed = '2026-08-31';
    wanted = '2026-08-01';
    await look();
    expect(mockedOpen).toHaveBeenLastCalledWith(GROUP_ID, '2026-01-01');
    expect(result.current).toMatchObject({isCovered: false, isLoading: true});
  });

  it('says why it did not come, once, and lets go of it with another period', async () => {
    holdNothing();
    mockedOpen.mockRejectedValue({kind: 'rate_limited'});
    const {result, look} = await render();
    expect(result.current).toMatchObject({
      errorKind: 'rate_limited',
      isLoading: false,
    });
    await look();
    expect(mockedOpen).toHaveBeenCalledTimes(1);

    mockedOpen.mockReturnValue(new Promise(() => {}));
    wanted = '2026-08-31';
    await look();
    expect(mockedOpen).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({
      errorKind: undefined,
      isLoading: true,
    });
  });

  it('forgets an old failure when it reads the same days again', async () => {
    mockedIsFresh.mockImplementation((_, since) => since === undefined);
    needed = '2026-08-31';
    wanted = '2026-08-01';
    mockedOpen.mockRejectedValue({kind: 'unknown'});
    const {result, look} = await render();
    expect(result.current.errorKind).toBe('unknown');

    // The days of another period are all here.
    needed = '2026-10-31';
    wanted = '2026-10-01';
    await look();
    expect(result.current.errorKind).toBeUndefined();

    mockedOpen.mockReturnValue(new Promise(() => {}));
    needed = '2026-08-31';
    wanted = '2026-08-01';
    await look();
    expect(mockedOpen).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({
      errorKind: undefined,
      isLoading: true,
    });
  });

  describe('of one group and then another', () => {
    const OTHER_ID = '-Nother0000000000000';
    const settlers: Record<string, {pass: () => void; fail: () => void}> = {};

    beforeEach(() => {
      holdNothing();
      mockStore = {
        ...mockStore,
        [`${ONYXKEYS.COLLECTION.GROUP}${OTHER_ID}`]: mockStore[GROUP_KEY],
        [ONYXKEYS.GROUP_LIST]: {
          groups: {
            [GROUP_ID]: buildGroupListItem(),
            [OTHER_ID]: buildGroupListItem(),
          },
          invites: {},
        },
      };
      mockedOpen.mockImplementation(
        id =>
          new Promise((resolve, reject) => {
            settlers[id] = {
              pass: resolve,
              fail: () =>
                reject(Object.assign(new Error('No'), {kind: 'rate_limited'})),
            };
          }),
      );
    });

    it('does not say of one what went wrong with the other', async () => {
      const {result, look} = await render();
      await act(async () => settlers[GROUP_ID].fail());
      expect(result.current.errorKind).toBe('rate_limited');
      groupID = OTHER_ID;
      await look();
      expect(result.current).toMatchObject({
        errorKind: undefined,
        isLoading: true,
      });
    });

    it('keeps what went wrong with one when the other comes late', async () => {
      const {result, look} = await render();
      groupID = OTHER_ID;
      await look();
      await act(async () => settlers[OTHER_ID].fail());
      await act(async () => settlers[GROUP_ID].pass());
      expect(result.current).toMatchObject({
        errorKind: 'rate_limited',
        isLoading: false,
      });
    });
  });

  it('says that days are missing when they were asked for a moment ago', async () => {
    needed = '2026-08-31';
    wanted = '2026-08-01';
    mockedIsFresh.mockReturnValue(true);
    const {result} = await render();
    expect(mockedOpen).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      isCovered: false,
      isLoading: false,
      errorKind: 'unknown',
    });
  });

  it('keeps what is here when a later read fails', async () => {
    mockedOpen.mockRejectedValue({kind: 'unknown'});
    const {result} = await render();
    expect(result.current).toMatchObject({
      errorKind: 'unknown',
      isCovered: true,
      isLoading: false,
    });
    expect(result.current.statistics).toBeDefined();
  });

  it('says nothing of a failed read ahead while what is on screen is new', async () => {
    // Read a moment ago, but not as far back as the next step needs.
    mockedIsFresh.mockImplementation((_, since) => since === undefined);
    needed = '2026-10-01';
    wanted = '2026-08-31';
    mockedOpen.mockRejectedValue({kind: 'unknown'});
    const {result, look} = await render();
    expect(mockedOpen).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({
      isCovered: true,
      isLoading: false,
      errorKind: undefined,
    });

    // The step there asks again, and says so if it's in vain.
    needed = '2026-08-31';
    wanted = '2026-08-01';
    await look();
    expect(mockedOpen).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({
      isCovered: false,
      errorKind: 'unknown',
    });
  });

  it('starts over on a refresh', async () => {
    holdNothing();
    mockedOpen.mockRejectedValueOnce({kind: 'unknown'});
    const {result} = await render();
    expect(result.current.errorKind).toBe('unknown');
    mockedOpen.mockReturnValue(new Promise(() => {}));
    act(() => {
      result.current.refresh();
    });
    expect(mockedOpen).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({
      errorKind: undefined,
      isLoading: true,
    });
  });

  it('asks for nothing offline, and says so only about days it does not have', async () => {
    mockIsOffline = true;
    const {result, look} = await render();
    expect(result.current).toMatchObject({
      errorKind: undefined,
      isCovered: true,
    });
    needed = '2026-08-31';
    await look();
    expect(result.current).toMatchObject({
      errorKind: 'offline',
      isCovered: false,
      isLoading: false,
    });
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it('does not wait for ever for days the server does not send', async () => {
    needed = '2020-01-01';
    wanted = '2019-01-01';
    const {result} = await render();
    expect(mockedOpen).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({
      isCovered: false,
      isLoading: false,
      errorKind: 'unknown',
    });
  });
});
