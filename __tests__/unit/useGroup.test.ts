/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What a group's screen is told: the group, that it's on its way, that it's
 * gone, or why it didn't come. And when it asks the server (docs/groups.md, 8.2).
 */
import {act, renderHook} from '@testing-library/react-native';
import useGroup from '@hooks/useGroup';
import * as GroupActions from '@userActions/Group';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import {
  buildGroup,
  buildGroupListItem,
  buildGroupSession,
  GROUP_ID,
  GROUP_KEY,
  ME,
} from '../utils/groupFixtures';

let mockAreGroupsEnabled = true;
let mockAreSessionsEnabled = true;
let mockIsOffline = false;
let mockIsFocused = true;
let mockStorageStatus = 'loaded';
let mockStore: Record<string, unknown> = {};

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockStore[key], {status: mockStorageStatus}],
  };
});
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsFocused,
}));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useGroupSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreSessionsEnabled,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  openGroup: jest.fn(),
  getGroupErrorKind: jest.fn((error: {kind: string}) => error.kind),
}));

const mockedOpen = jest.mocked(GroupActions.openGroup);

function hold(group: unknown = buildGroup(), isListed = true): void {
  mockStore = {
    [GROUP_KEY]: group,
    [ONYXKEYS.GROUP_LIST]: {
      groups: isListed ? {[GROUP_ID]: buildGroupListItem()} : {},
      invites: {},
    },
  };
}

/** Render it and let the read it starts come back. */
async function render(groupID: string | undefined = GROUP_ID) {
  const hook = renderHook(() => useGroup(groupID));
  await act(async () => {});
  return hook;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = true;
  mockAreSessionsEnabled = true;
  mockIsOffline = false;
  mockIsFocused = true;
  mockStorageStatus = 'loaded';
  mockedOpen.mockResolvedValue(undefined);
  hold();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useGroup', () => {
  it('gives the group, and what the user is and may do in it', async () => {
    const {result} = await render();
    expect(result.current).toMatchObject({
      status: 'ready',
      userID: ME,
      role: CONST.GROUP.ROLE.MEMBER,
      errorKind: undefined,
      isOffline: false,
    });
    expect(result.current.group?.name).toBe('Pivaři');
    expect(result.current.permissions).toMatchObject({
      canInvite: true,
      canEdit: false,
    });
    expect(mockedOpen).toHaveBeenCalledWith(GROUP_ID);
  });

  it('is loading, with the name from the list, until the group is there', async () => {
    hold(null);
    mockedOpen.mockReturnValue(new Promise(() => {}));
    const {result} = await render();
    expect(result.current.status).toBe('loading');
    expect(result.current.listItem?.name).toBe('Pivaři');
  });

  it('takes a change without the group for no group', async () => {
    hold({members: {[ME]: {role: 'admin', joined_at: 1}}});
    mockedOpen.mockReturnValue(new Promise(() => {}));
    const {result} = await render();
    expect(result.current.status).toBe('loading');
    expect(result.current.group).toBeUndefined();
  });

  it('is gone when the list does not have it, whatever is still held', async () => {
    hold(buildGroup(), false);
    mockedOpen.mockRejectedValue({kind: 'not_found'});
    const {result} = await render();
    expect(result.current.status).toBe('gone');
    expect(result.current.group).toBeUndefined();
  });

  it('keeps showing the group over a 404 while the list has it', async () => {
    mockedOpen.mockRejectedValue({kind: 'not_found'});
    const {result} = await render();
    expect(result.current.status).toBe('ready');
    expect(result.current.errorKind).toBe('not_found');
  });

  it('says why it did not come', async () => {
    hold(null);
    mockedOpen.mockRejectedValue({kind: 'rate_limited'});
    const {result} = await render();
    expect(result.current).toMatchObject({
      status: 'failed',
      errorKind: 'rate_limited',
    });
    hold();
    mockedOpen.mockResolvedValue(undefined);
    await act(() => result.current.refresh());
    expect(result.current).toMatchObject({
      status: 'ready',
      errorKind: undefined,
    });
  });

  it('shows what it has offline, asks for nothing, and says so without it', async () => {
    mockIsOffline = true;
    const held = await render();
    expect(held.result.current).toMatchObject({
      status: 'ready',
      isOffline: true,
    });
    hold(null);
    const empty = await render();
    expect(empty.result.current).toMatchObject({
      status: 'failed',
      errorKind: 'offline',
    });
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it('waits for the storage before it asks', async () => {
    mockStorageStatus = 'loading';
    const {rerender} = await render();
    expect(mockedOpen).not.toHaveBeenCalled();
    mockStorageStatus = 'loaded';
    rerender({});
    await act(async () => {});
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing and shows nothing with groups off', async () => {
    mockAreGroupsEnabled = false;
    const {result} = await render();
    expect(result.current).toMatchObject({status: 'gone', group: undefined});
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it('reads again on every visit', async () => {
    const {rerender} = await render();
    mockIsFocused = false;
    rerender({});
    mockIsFocused = true;
    rerender({});
    await act(async () => {});
    expect(mockedOpen).toHaveBeenCalledTimes(2);
  });

  describe('while a session is on in it', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      hold(buildGroup({sessions: {s1: buildGroupSession()}}));
    });

    it('reads it every minute, and stops when the user looks away', async () => {
      const {rerender} = await render();
      expect(mockedOpen).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(CONST.GROUP.SESSION_REFRESH_INTERVAL);
      });
      expect(mockedOpen).toHaveBeenCalledTimes(2);

      mockIsFocused = false;
      rerender({});
      await act(async () => {
        jest.advanceTimersByTime(3 * CONST.GROUP.SESSION_REFRESH_INTERVAL);
      });
      expect(mockedOpen).toHaveBeenCalledTimes(2);
    });

    it('does not with shared sessions off, since none is shown', async () => {
      mockAreSessionsEnabled = false;
      await render();
      await act(async () => {
        jest.advanceTimersByTime(3 * CONST.GROUP.SESSION_REFRESH_INTERVAL);
      });
      expect(mockedOpen).toHaveBeenCalledTimes(1);
    });
  });
});
