/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The sessions on a group's page: those of the members who are the user's friends
 * right now, and none of the user's own (docs/groups.md, 4.3 and 8.2).
 */
import {act, renderHook} from '@testing-library/react-native';
import useGroupFeed from '@hooks/useGroupFeed';
import {fetchGroupFeedPage} from '@userActions/Group';
import {fetchSessionsPage} from '@userActions/SessionFeed';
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

type Session = {start_time: number; shared_id?: string};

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
      },
    },
    [ONYXKEYS.USER_DATA_LIST]: {[ME]: {earliest_session_at: 4400}},
    [ONYXKEYS.SESSIONS_LOADED_FROM]: {[ME]: 0},
  };
}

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
  it("has the friends' sessions in it, and none of the user's own", async () => {
    const hook = await render();
    expect(ids(hook)).toEqual(['k1', 't1']);
    expect(mockedFetch).toHaveBeenCalledWith(
      GROUP_ID,
      undefined,
      expect.any(Number),
    );
    expect(mockedOwnFetch).not.toHaveBeenCalled();
  });

  it("shows a session the user was in as the friend's card, once", async () => {
    mockStore[ONYXKEYS.CACHED_DRINKING_SESSIONS] = {
      [ME]: {s1: {start_time: 5000}},
    };
    mockStore[GROUP_FEED_KEY] = feedOf([
      [KUBA, 's1', {start_time: 5000}],
      [TERKA, 's1', {start_time: 5100}],
      [TERKA, 't1', {start_time: 3000}],
    ]);
    const hook = await render();
    expect(ids(hook)).toEqual(['s1', 't1']);
    expect([KUBA, TERKA]).toContain(hook.result.current.items[0]?.ownerID);
  });

  it('drops somebody the moment they are not a friend any more', async () => {
    const hook = await render();
    mockUserData = {friends: {[KUBA]: true}};
    hook.rerender({});
    await act(async () => {});
    expect(ids(hook)).toEqual(['k1']);
    mockUserData = {friends: {[KUBA]: true}, blocked: {[KUBA]: true}};
    hook.rerender({});
    await act(async () => {});
    expect(ids(hook)).toEqual([]);
  });

  it('does not repeat a session the page shows as on', async () => {
    hold({group: buildGroup({sessions: {k1: buildGroupSession()}})});
    expect(ids(await render())).toEqual(['t1']);
    // Without shared sessions the page shows none, so nothing is repeated.
    mockAreSessionsEnabled = false;
    expect(ids(await render())).toEqual(['k1', 't1']);
  });

  it('is empty and asks for nothing when nobody in the group is a friend', async () => {
    mockUserData = {friends: {}};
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

  it('says it is empty once the friends turn out to have none', async () => {
    mockStore[GROUP_FEED_KEY] = undefined;
    const hook = await render();
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(hook.result.current).toMatchObject({
      items: [],
      hasMore: false,
      isLoadingMore: false,
      hasFailed: false,
    });
  });

  it('reads older pages one at a time, until something new shows up', async () => {
    mockedFetch.mockResolvedValueOnce({nextCursor: '3000'});
    const hook = await render();
    expect(hook.result.current.hasMore).toBe(true);
    expect(mockedFetch).toHaveBeenCalledTimes(1);

    // The first older page is all Adam's, who isn't a friend.
    mockedFetch.mockResolvedValueOnce({nextCursor: '2000'});
    mockedFetch.mockImplementationOnce(() => {
      mockStore[GROUP_FEED_KEY] = feedOf([
        [KUBA, 'k1', {start_time: 5000}],
        [TERKA, 't1', {start_time: 3000}],
        [KUBA, 'k0', {start_time: 1500}],
      ]);
      return Promise.resolve({nextCursor: '1500'});
    });
    act(() => hook.result.current.loadMore());
    expect(hook.result.current.isLoadingMore).toBe(true);
    await act(async () => {});
    await act(async () => {});
    expect(mockedFetch.mock.calls.map(([, before]) => before)).toEqual([
      undefined,
      '3000',
      '2000',
    ]);
    expect(ids(hook)).toEqual(['k1', 't1', 'k0']);
    expect(hook.result.current).toMatchObject({
      hasMore: true,
      isLoadingMore: false,
    });
  });

  it('stops at a page that did not come, and asks again when told to', async () => {
    mockedFetch.mockResolvedValueOnce({nextCursor: '3000'});
    const hook = await render();
    mockedFetch.mockRejectedValueOnce(new Error('boom'));
    act(() => hook.result.current.loadMore());
    await act(async () => {});
    expect(hook.result.current).toMatchObject({
      hasFailed: true,
      isLoadingMore: false,
    });
    expect(mockedFetch).toHaveBeenCalledTimes(2);

    act(() => hook.result.current.loadMore());
    await act(async () => {});
    expect(mockedFetch).toHaveBeenCalledTimes(3);
    expect(hook.result.current).toMatchObject({
      hasFailed: false,
      hasMore: false,
    });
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
