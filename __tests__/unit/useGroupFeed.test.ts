/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The sessions on a group's page: those of the members who are the user's friends
 * right now, and between them the user's own that aren't private (docs/groups.md,
 * 4.3 and 8.2).
 * The paging itself is Home's, and `useSessionFeed.test.ts` covers it.
 */
import {act, renderHook} from '@testing-library/react-native';
import useGroupFeed from '@hooks/useGroupFeed';
import {fetchGroupFeedPage} from '@userActions/Group';
import {fetchSessionsPage} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import {
  ADAM,
  buildGroup,
  buildGroupListItem,
  buildGroupSession,
  GROUP_FEED_KEY,
  GROUP_ID,
  GROUP_KEY,
  KUBA,
  ME,
  TERKA,
} from '../utils/groupFixtures';

let mockAreGroupsEnabled = true;
let mockAreSessionsEnabled = true;
let mockIsFeedEnabled = true;
let mockIsOffline = false;
let mockIsFocused = true;
let mockUserData: Record<string, unknown> = {};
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
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: () => mockIsFeedEnabled,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  fetchGroupFeedPage: jest.fn(),
}));
jest.mock('@userActions/SessionFeed', () => ({
  __esModule: true,
  fetchSessionsPage: jest.fn(),
  fetchFeedPage: jest.fn(),
}));

const mockedFetch = jest.mocked(fetchGroupFeedPage);
const mockedOwnFetch = jest.mocked(fetchSessionsPage);

type Session = {start_time: number; visibility?: string};

/** The feed as it's stored: `<owner>_<session>`, like Home's. */
function feedOf(
  sessions: Array<[owner: string, id: string, session: Session]>,
) {
  return {
    items: Object.fromEntries(
      sessions.map(([owner, id, session]) => [
        `${owner}_${id}`,
        {owner_uid: owner, session_id: id, session},
      ]),
    ),
  };
}

function hold({group = buildGroup()} = {}): void {
  mockStore = {
    [GROUP_KEY]: group,
    [ONYXKEYS.GROUP_LIST]: {
      groups: {[GROUP_ID]: buildGroupListItem()},
      invites: {},
    },
    [GROUP_FEED_KEY]: feedOf([
      [KUBA, 'k1', {start_time: 5000}],
      [TERKA, 't1', {start_time: 3000}],
      [ADAM, 'a1', {start_time: 4000}],
    ]),
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [ME]: {
        mine: {start_time: 4500},
        secret: {
          start_time: 4400,
          visibility: CONST.SESSION.VISIBILITY.PRIVATE,
        },
      },
    },
    [ONYXKEYS.USER_DATA_LIST]: {[ME]: {earliest_session_at: 4400}},
    [ONYXKEYS.SESSIONS_LOADED_FROM]: {[ME]: 0},
  };
}

/** The user's own sessions as far as they're loaded, with older ones to come. */
function holdOwn(own: Record<string, number>, loadedFrom: number): void {
  mockStore = {
    ...mockStore,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [ME]: Object.fromEntries(
        Object.entries(own).map(([id, start]) => [id, {start_time: start}]),
      ),
    },
    [ONYXKEYS.USER_DATA_LIST]: {[ME]: {earliest_session_at: 1}},
    [ONYXKEYS.SESSIONS_LOADED_FROM]: {[ME]: loadedFrom},
  };
}
const holdMoreOfTheirOwn = () => holdOwn({mine: 4500}, 4500);

async function render() {
  const hook = renderHook(() => useGroupFeed(GROUP_ID));
  await act(async () => {});
  return hook;
}

const ids = (hook: Awaited<ReturnType<typeof render>>) =>
  hook.result.current.items.map(item => item.sessionId);

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = true;
  mockAreSessionsEnabled = true;
  mockIsFeedEnabled = true;
  mockIsOffline = false;
  mockIsFocused = true;
  mockUserData = {friends: {[KUBA]: true, [TERKA]: true}};
  mockedFetch.mockResolvedValue({nextCursor: null});
  mockedOwnFetch.mockResolvedValue({
    nextCursor: null,
    count: 0,
  });
  hold();
});

describe('useGroupFeed', () => {
  it("has the friends' sessions in it, and the user's own that aren't private in between", async () => {
    const hook = await render();
    expect(ids(hook)).toEqual(['k1', 'mine', 't1']);
    expect(mockedFetch).toHaveBeenCalledWith(
      GROUP_ID,
      undefined,
      expect.any(Number),
    );
  });

  it('drops somebody the moment they are not a friend any more', async () => {
    const hook = await render();
    mockUserData = {friends: {[KUBA]: true}};
    hook.rerender({});
    await act(async () => {});
    // The user's own has no friend's session under it any more.
    expect(ids(hook)).toEqual(['k1']);
    mockUserData = {friends: {[KUBA]: true}, blocked: {[KUBA]: true}};
    hook.rerender({});
    await act(async () => {});
    expect(ids(hook)).toEqual([]);
  });

  it('does not repeat a session the page shows as on', async () => {
    hold({group: buildGroup({sessions: {k1: buildGroupSession()}})});
    expect(ids(await render())).toEqual(['mine', 't1']);
    // Without shared sessions the page shows none, so nothing is repeated.
    mockAreSessionsEnabled = false;
    expect(ids(await render())).toEqual(['k1', 'mine', 't1']);
  });

  it('is empty and asks for nothing when nobody in the group is a friend', async () => {
    mockUserData = {friends: {}};
    holdMoreOfTheirOwn();
    const hook = await render();
    expect(hook.result.current).toMatchObject({
      items: [],
      hasMore: false,
      isLoadingMore: false,
      hasFailed: false,
    });
    expect(mockedFetch).not.toHaveBeenCalled();
    expect(mockedOwnFetch).not.toHaveBeenCalled();
  });

  it('is empty until a friend has a session, and does not read through the own ones for it', async () => {
    holdMoreOfTheirOwn();
    mockStore[GROUP_FEED_KEY] = undefined;
    const hook = await render();
    expect(mockedFetch).toHaveBeenCalled();
    expect(hook.result.current).toMatchObject({
      items: [],
      hasMore: false,
      isLoadingMore: false,
      hasFailed: false,
    });
    expect(mockedOwnFetch).not.toHaveBeenCalled();
  });

  it("ends with a friend's oldest session, and reads the own ones no further", async () => {
    // Loaded down to 4500, and Terka's is from 3000.
    holdMoreOfTheirOwn();
    const hook = await render();
    expect(ids(hook)).toEqual(['k1', 'mine']);
    expect(hook.result.current.hasMore).toBe(true);

    act(() => hook.result.current.loadMore());
    await act(async () => {});
    expect(mockedOwnFetch).toHaveBeenCalledTimes(1);
    holdOwn({mine: 4500, between: 3500, older: 2000}, 2000);
    hook.rerender({});
    await act(async () => {});
    expect(ids(hook)).toEqual(['k1', 'mine', 'between', 't1']);
    expect(hook.result.current.hasMore).toBe(false);

    act(() => hook.result.current.loadMore());
    await act(async () => {});
    expect(mockedOwnFetch).toHaveBeenCalledTimes(1);
  });

  it('reads the newest page at most once a minute', async () => {
    const hook = await render();
    mockIsFocused = false;
    hook.rerender({});
    mockIsFocused = true;
    hook.rerender({});
    await act(async () => {});
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });

  it('shows what is stored offline and asks for nothing', async () => {
    mockIsOffline = true;
    const hook = await render();
    expect(ids(hook)).toContain('k1');
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['groups', () => (mockAreGroupsEnabled = false)],
    ['the feed', () => (mockIsFeedEnabled = false)],
  ])('is empty and asks for nothing with %s off', async (_flag, switchOff) => {
    switchOff();
    const hook = await render();
    expect(hook.result.current).toMatchObject({isEnabled: false, items: []});
    expect(mockedFetch).not.toHaveBeenCalled();
  });
});
