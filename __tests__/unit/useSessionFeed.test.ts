/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

import {act, renderHook} from '@testing-library/react-native';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useSessionFeed from '@hooks/useSessionFeed';
import {fetchFeedPage, fetchSessionsPage} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FeedPage, SessionsPage} from '@src/types/onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: jest.fn(),
  // The hook's imports reach modules that register Onyx listeners at load;
  // they must not throw, and nothing here reads what they subscribe to.
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
}));

jest.mock('@userActions/SessionFeed', () => ({
  __esModule: true,
  fetchSessionsPage: jest.fn(),
  fetchFeedPage: jest.fn(),
}));

jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockedUseOnyx = jest.mocked(useOnyx);
const mockedUserData = jest.mocked(useCurrentUserData);
const mockedOwnFetch = jest.mocked(fetchSessionsPage);
const mockedFriendFetch = jest.mocked(fetchFeedPage);

const UID = 'u1';
const ANN = 'ann';

type Sessions = Record<string, {start_time: number}>;

type OnyxState = {
  sessions?: Sessions | null;
  earliest?: number;
  loadedFrom?: number;

  /** Ann's sessions, as the last reads of the feed left them */
  anns?: Sessions;

  isStorageRead?: boolean;
};

function setOnyx({
  sessions,
  earliest,
  loadedFrom,
  anns,
  isStorageRead = true,
}: OnyxState): void {
  const values: Record<string, unknown> = {
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]:
      sessions === undefined ? undefined : {[UID]: sessions},
    [ONYXKEYS.USER_DATA_LIST]:
      earliest === undefined ? {} : {[UID]: {earliest_session_at: earliest}},
    [ONYXKEYS.SESSIONS_LOADED_FROM]:
      loadedFrom === undefined ? undefined : {[UID]: loadedFrom},
    [ONYXKEYS.SESSION_FEED]: anns && {
      items: Object.fromEntries(
        Object.entries(anns).map(([id, session]) => [
          `${ANN}_${id}`,
          {owner_uid: ANN, session_id: id, session},
        ]),
      ),
    },
  };
  mockedUseOnyx.mockImplementation(((key: string) => [
    values[key],
    {status: isStorageRead ? 'loaded' : 'loading'},
  ]) as unknown as typeof useOnyx);
}

function setFriends(friends?: Record<string, boolean>): void {
  mockedUserData.mockReturnValue({
    profile: {display_name: 'Me'},
    friends,
  } as unknown as ReturnType<typeof useCurrentUserData>);
}

/** A fetch whose resolution the test controls. */
function defer<TPage>(mocked: jest.Mock) {
  let resolve!: (page: TPage | undefined) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<TPage | undefined>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  mocked.mockReturnValueOnce(promise);
  return {resolve, reject};
}
const deferOwnPage = () => defer<SessionsPage>(mockedOwnFetch);
const deferFriendPage = () => defer<FeedPage>(mockedFriendFetch);

const render = (isEnabled = true) =>
  renderHook(() => useSessionFeed(UID, isEnabled));

type Feed = ReturnType<typeof render>['result'];
const ids = (feed: Feed) => feed.current.items.map(item => item.sessionId);

beforeEach(() => {
  jest.resetAllMocks();
  setFriends(undefined);
});

describe('useSessionFeed, of your own sessions', () => {
  it('lists the cached sessions newest first', () => {
    setOnyx({sessions: {old: {start_time: 1000}, recent: {start_time: 3000}}});
    const {result} = render();
    expect(ids(result)).toEqual(['recent', 'old']);
    expect(result.current.hasMore).toBe(true);
    expect(result.current.isLoadingMore).toBe(false);
    expect(mockedOwnFetch).not.toHaveBeenCalled();
    expect(mockedFriendFetch).not.toHaveBeenCalled();
  });

  it('asks for the page below the oldest loaded session', async () => {
    const sessions = {old: {start_time: 1000}, recent: {start_time: 3000}};
    setOnyx({sessions});
    const page = deferOwnPage();
    const {result, rerender} = render();

    act(() => result.current.loadMore());
    expect(mockedOwnFetch).toHaveBeenCalledWith(UID, 1000);
    expect(result.current.isLoadingMore).toBe(true);

    // A second call while the first is in flight is dropped.
    act(() => result.current.loadMore());
    expect(mockedOwnFetch).toHaveBeenCalledTimes(1);

    setOnyx({sessions: {...sessions, older: {start_time: 500}}});
    rerender({});
    await act(async () => {
      page.resolve({nextCursor: 500, count: 1});
    });
    expect(ids(result)).toEqual(['recent', 'old', 'older']);
    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.hasMore).toBe(true);
    expect(mockedOwnFetch).toHaveBeenCalledTimes(1);
  });

  it('fills itself when nothing is loaded yet, once it shows', () => {
    setOnyx({sessions: {}});
    const {result} = render(false);
    expect(mockedOwnFetch).not.toHaveBeenCalled();
    expect(result.current.hasMore).toBe(true);

    deferOwnPage();
    render();
    expect(mockedOwnFetch).toHaveBeenCalledWith(UID, undefined);
  });

  it('stops once the server says nothing is older than the cursor', async () => {
    setOnyx({sessions: {old: {start_time: 1000}}});
    const page = deferOwnPage();
    const {result, rerender} = render();

    act(() => result.current.loadMore());
    await act(async () => {
      page.resolve({nextCursor: null, count: 0});
    });
    expect(result.current.hasMore).toBe(false);
    expect(result.current.isLoadingMore).toBe(false);

    act(() => result.current.loadMore());
    expect(mockedOwnFetch).toHaveBeenCalledTimes(1);

    // A full re-baseline shrank the map to the boot window: the cursor moved.
    deferOwnPage();
    setOnyx({sessions: {recent: {start_time: 3000}}});
    rerender({});
    expect(result.current.hasMore).toBe(true);
  });

  it('stops without a round trip at the first session, or with all of them loaded', () => {
    setOnyx({sessions: {first: {start_time: 1000}}, earliest: 1000});
    expect(render().result.current.hasMore).toBe(false);

    setOnyx({sessions: {first: {start_time: 1000}}, loadedFrom: 0});
    const {result} = render();
    expect(result.current.hasMore).toBe(false);
    act(() => result.current.loadMore());
    expect(mockedOwnFetch).not.toHaveBeenCalled();
  });

  it('does not take a discarded (offline) or failed page for the end', async () => {
    setOnyx({sessions: {old: {start_time: 1000}}});
    const discarded = deferOwnPage();
    const {result} = render();
    act(() => result.current.loadMore());
    await act(async () => {
      discarded.resolve(undefined);
    });
    expect(result.current.hasMore).toBe(true);
    expect(result.current.isLoadingMore).toBe(false);
    expect(mockedOwnFetch).toHaveBeenCalledTimes(1);

    // Scrolling to the end again is what tries again.
    const failed = deferOwnPage();
    act(() => result.current.loadMore());
    expect(mockedOwnFetch).toHaveBeenCalledTimes(2);
    await act(async () => {
      failed.reject(new Error('network'));
    });
    expect(result.current.hasMore).toBe(true);
    expect(result.current.isLoadingMore).toBe(false);
  });

  it('has nothing to page before the snapshot arrives', () => {
    setOnyx({});
    const {result} = render();
    expect(result.current.items).toEqual([]);
    expect(result.current.hasMore).toBe(false);
  });
});

describe('useSessionFeed, with friends', () => {
  const sessions = {o2: {start_time: 4000}, o1: {start_time: 1000}};
  const anns = {f1: {start_time: 2000}};

  beforeEach(() => setFriends({[ANN]: true}));

  it('reads the first page and then shows both', async () => {
    setOnyx({sessions, loadedFrom: 0});
    const page = deferFriendPage();
    const {result, rerender} = render();

    // Nothing of yours yet: a friend's newer session may still push in above.
    expect(result.current.items).toEqual([]);
    expect(result.current.hasLoadedFriends).toBe(false);
    expect(mockedFriendFetch).toHaveBeenCalledWith(
      undefined,
      CONST.SESSION_FEED_PAGE_SIZE,
    );

    setOnyx({sessions, loadedFrom: 0, anns});
    rerender({});
    await act(async () => {
      page.resolve({nextCursor: null});
    });
    expect(ids(result)).toEqual(['o2', 'f1', 'o1']);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.hasLoadedFriends).toBe(true);
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
  });

  // Home keeps its skeleton cards up by this.
  it('is loading until the first of both are in, or could not be read', async () => {
    setOnyx({sessions, loadedFrom: 0});
    const page = deferFriendPage();
    const {result} = render();
    expect(result.current.entries).toEqual([]);
    expect(result.current.isLoadingMore).toBe(true);

    await act(async () => {
      page.reject(new Error('network'));
    });
    expect(ids(result)).toEqual(['o2', 'o1']);
    expect(result.current.isLoadingMore).toBe(false);
  });

  it('reads on from the cursor the last page came with', async () => {
    setOnyx({sessions, loadedFrom: 0, anns});
    const first = deferFriendPage();
    const {result} = render();
    await act(async () => {
      const read = result.current.refresh();
      first.resolve({nextCursor: 'cursor-1'});
      await read;
    });
    // What's below the oldest loaded friend's session waits for the next page.
    expect(ids(result)).toEqual(['o2', 'f1']);

    const second = deferFriendPage();
    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenLastCalledWith(
      'cursor-1',
      CONST.SESSION_FEED_PAGE_SIZE,
    );
    await act(async () => {
      second.resolve({nextCursor: null});
    });
    expect(ids(result)).toEqual(['o2', 'f1', 'o1']);
  });

  it('shows your own sessions when friends cannot be read', async () => {
    setOnyx({sessions, loadedFrom: 0});
    const page = deferFriendPage();
    const {result} = render();
    await act(async () => {
      page.resolve(undefined);
    });
    expect(ids(result)).toEqual(['o2', 'o1']);
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
    // Not the end: theirs are still to come.
    expect(result.current.hasMore).toBe(true);
    expect(result.current.isLoadingMore).toBe(false);

    // Yours stay while friends are asked for again.
    const again = deferFriendPage();
    let read = Promise.resolve();
    act(() => {
      read = result.current.refresh();
    });
    expect(ids(result)).toEqual(['o2', 'o1']);
    await act(async () => {
      again.resolve({nextCursor: null});
      await read;
    });
    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
    expect(result.current.hasMore).toBe(false);
  });

  it('asks for friends again at the end of your own sessions', async () => {
    setOnyx({sessions, loadedFrom: 0});
    const page = deferFriendPage();
    const {result} = render();
    await act(async () => {
      page.reject(new Error('network'));
    });

    const again = deferFriendPage();
    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
    expect(result.current.isLoadingMore).toBe(true);
    await act(async () => {
      again.reject(new Error('network'));
    });
    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
    expect(result.current.isLoadingMore).toBe(false);
  });

  it('shows stored friends when none of your own are there and cannot be read', async () => {
    setOnyx({sessions: {}, anns});
    const friendPage = deferFriendPage();
    const ownPage = deferOwnPage();
    const {result} = render();
    await act(async () => {
      const read = result.current.refresh();
      friendPage.resolve(undefined);
      ownPage.resolve(undefined);
      await read;
    });
    expect(ids(result)).toEqual(['f1']);
    expect(result.current.hasMore).toBe(true);
  });

  it('runs one request at a time, and shares a refresh that is waiting', async () => {
    setOnyx({sessions, loadedFrom: 0, anns});
    const first = deferFriendPage();
    const {result} = render();
    let reads: Array<Promise<void>> = [];
    act(() => {
      reads = [result.current.refresh(), result.current.refresh()];
    });
    act(() => result.current.loadMore());
    await act(async () => {
      first.resolve({nextCursor: null});
      await Promise.all(reads);
    });
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
  });

  it('refreshes as much as is loaded, up to what the server allows', async () => {
    const many = Object.fromEntries(
      Array.from({length: 70}, (_, index) => [
        `f${index}`,
        {start_time: 9000 - index},
      ]),
    );
    setOnyx({sessions, loadedFrom: 0, anns: many});
    const page = deferFriendPage();
    const {result} = render();
    await act(async () => {
      const read = result.current.refresh();
      page.resolve({nextCursor: null});
      await read;
    });
    expect(mockedFriendFetch).toHaveBeenCalledWith(
      undefined,
      CONST.SESSION_FEED_MAX_PAGE_SIZE,
    );
  });

  it('does not call the stored feed loaded before it knows whose to show', () => {
    setOnyx({sessions, loadedFrom: 0, anns});
    mockedUserData.mockReturnValue({});
    const {result} = render();
    expect(result.current.friendIDs).toBeUndefined();
    expect(result.current.hasLoadedFriends).toBe(false);
    // Nor does it show yours, which friends' may have to go in between of.
    expect(result.current.items).toEqual([]);
    expect(result.current.hasMore).toBe(true);
  });

  it('waits for the stored feed before it reads a new one', () => {
    setOnyx({sessions, loadedFrom: 0, isStorageRead: false});
    const {result, rerender} = render();
    act(() => {
      result.current.refresh();
    });
    expect(mockedFriendFetch).not.toHaveBeenCalled();

    deferFriendPage();
    setOnyx({sessions, loadedFrom: 0, anns});
    rerender({});
    act(() => {
      result.current.refresh();
    });
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
  });

  it('reads once more when somebody is added while a page is on its way', async () => {
    setOnyx({sessions, loadedFrom: 0, anns});
    const first = deferFriendPage();
    const {result, rerender} = render();
    act(() => {
      result.current.refresh();
    });

    setFriends({[ANN]: true, bob: true});
    rerender({});
    const second = deferFriendPage();
    let read = Promise.resolve();
    act(() => {
      read = result.current.refresh();
    });
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
    await act(async () => {
      first.resolve({nextCursor: null});
    });
    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
    await act(async () => {
      second.resolve({nextCursor: null});
      await read;
    });
  });
});
