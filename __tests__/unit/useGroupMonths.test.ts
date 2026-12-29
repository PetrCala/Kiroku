/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The comparison is asked for by somebody who takes part in it and nobody else,
 * and not more often than the server counts (docs/groups.md, 8.4).
 */
import {act, renderHook} from '@testing-library/react-native';
import useGroupMonths from '@hooks/useGroupMonths';
import * as GroupActions from '@userActions/Group';
import ONYXKEYS from '@src/ONYXKEYS';
import {
  buildGroup,
  buildGroupListItem,
  buildGroupMonths,
  GROUP_ID,
  GROUP_KEY,
  GROUP_MONTHS_KEY,
} from '../utils/groupFixtures';

let mockIsOffline = false;
let mockIsFocused = true;
let mockAreGroupsEnabled = true;
let mockStore: Record<string, unknown> = {};

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockStore[key], {status: 'loaded'}],
  };
});
// It goes by real Onyx, which this fakes. groupEmptiedKeys.test.ts has that one.
jest.mock('@hooks/useHasReadOnyx', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsFocused,
}));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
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
  openGroupMonths: jest.fn(),
  isGroupMonthsFresh: jest.fn(),
  getGroupErrorKind: jest.fn((error: {kind: string}) => error.kind),
}));

const mockedOpen = jest.mocked(GroupActions.openGroupMonths);
const mockedIsFresh = jest.mocked(GroupActions.isGroupMonthsFresh);

function hold({isSharing = true, hasMonths = true} = {}): void {
  mockStore = {
    [GROUP_KEY]: buildGroup({shares_month: isSharing}),
    [GROUP_MONTHS_KEY]: hasMonths ? buildGroupMonths() : undefined,
    [ONYXKEYS.GROUP_LIST]: {
      groups: {[GROUP_ID]: buildGroupListItem()},
      invites: {},
    },
  };
}

async function render() {
  const hook = renderHook(() => useGroupMonths(GROUP_ID));
  await act(async () => {});
  return hook;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockIsOffline = false;
  mockIsFocused = true;
  mockAreGroupsEnabled = true;
  mockedOpen.mockResolvedValue(undefined);
  mockedIsFresh.mockReturnValue(false);
  hold();
});

describe('useGroupMonths', () => {
  it('neither reads nor shows anything to somebody who does not compare', async () => {
    hold({isSharing: false});
    const {result} = await render();
    expect(result.current).toMatchObject({
      isSharing: false,
      months: undefined,
      isLoading: false,
    });
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it('reads it on a visit unless it was read in the last ten minutes', async () => {
    const {result, rerender} = await render();
    expect(result.current.months?.current.days).toBe(22);
    expect(mockedOpen).toHaveBeenCalledTimes(1);

    mockedIsFresh.mockReturnValue(true);
    mockIsFocused = false;
    rerender({});
    mockIsFocused = true;
    rerender({});
    await act(async () => {});
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('reads it when the app comes to the front, unless it is fresh or not on screen', async () => {
    const {rerender} = await render();
    mockedIsFresh.mockReturnValue(true);
    act(() => mockComeToFront());
    expect(mockedOpen).toHaveBeenCalledTimes(1);

    mockedIsFresh.mockReturnValue(false);
    act(() => mockComeToFront());
    await act(async () => {});
    expect(mockedOpen).toHaveBeenCalledTimes(2);

    mockIsFocused = false;
    rerender({});
    act(() => mockComeToFront());
    expect(mockedOpen).toHaveBeenCalledTimes(2);
  });

  it('reads it at once when the server took it away', async () => {
    mockedIsFresh.mockReturnValue(true);
    const {result, rerender} = await render();
    expect(mockedOpen).not.toHaveBeenCalled();
    hold({hasMonths: false});
    mockedOpen.mockReturnValue(new Promise(() => {}));
    rerender({});
    await act(async () => {});
    expect(mockedOpen).toHaveBeenCalledTimes(1);
    expect(result.current.isLoading).toBe(true);
  });

  it('says why it did not come, once', async () => {
    hold({hasMonths: false});
    mockedOpen.mockRejectedValue({kind: 'rate_limited'});
    const {result} = await render();
    expect(result.current).toMatchObject({
      errorKind: 'rate_limited',
      isLoading: false,
    });
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing offline, and says so with nothing to show', async () => {
    mockIsOffline = true;
    hold({hasMonths: false});
    const {result} = await render();
    expect(result.current).toMatchObject({
      errorKind: 'offline',
      isLoading: false,
    });
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it('does nothing with groups off', async () => {
    mockAreGroupsEnabled = false;
    const {result} = await render();
    expect(result.current).toMatchObject({isSharing: false, months: undefined});
    expect(mockedOpen).not.toHaveBeenCalled();
  });
});
