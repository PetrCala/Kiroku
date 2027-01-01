/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Somebody else's sessions for the list on their profile
 * (docs/session-feed.md, 10): read from the top on every visit, so that a
 * session its owner has deleted or made private since doesn't show, and read on
 * through pages that bring nothing the viewer may see.
 */
import {act, renderHook} from '@testing-library/react-native';
import {useOnyx} from 'react-native-onyx';
import useFriendSessionPages from '@hooks/useFriendSessionPages';
import useProfileSessions from '@hooks/useProfileSessions';
import {
  fetchFriendSessionsPage,
  fetchSessionsPage,
} from '@userActions/SessionFeed';
import type {FriendSessionsPage} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: jest.fn(),
  // The hooks' imports reach modules that register Onyx listeners at load;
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
  fetchFriendSessionsPage: jest.fn(),
}));

// The hook under test is the last to subscribe in a render, so this is its own.
let mockReconnect: (() => void) | undefined;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: ({onReconnect}: {onReconnect?: () => void} = {}) => {
    mockReconnect = onReconnect;
    return {isOffline: false};
  },
}));

const mockedUseOnyx = jest.mocked(useOnyx);
const mockedOwnFetch = jest.mocked(fetchSessionsPage);
const mockedFriendFetch = jest.mocked(fetchFriendSessionsPage);

const ME = 'me';
const ANN = 'ann';
const BIG_PAGE = CONST.OLDER_FRIEND_SESSIONS_PAGE_SIZE;

type Sessions = Record<
  string,
  {start_time: number; ongoing?: boolean; caption?: string}
>;

type OnyxState = {
  /** Whose sessions the device holds */
  sessions?: Record<string, Sessions>;

  /** The session of the user's own whose delete can still be undone */
  heldID?: string;
};

function setOnyx({sessions, heldID}: OnyxState): void {
  const values: Record<string, unknown> = {
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: sessions,
    [ONYXKEYS.USER_DATA_LIST]: {},
    [ONYXKEYS.HELD_SESSION_DELETE]: heldID
      ? {userID: ME, sessionId: heldID}
      : undefined,
  };
  mockedUseOnyx.mockImplementation(((key: string) => [
    values[key],
    {status: 'loaded'},
  ]) as unknown as typeof useOnyx);
}

type Answer = FriendSessionsPage | undefined;

/** A fetch whose resolution the test controls. */
function deferPage() {
  let resolve!: (page: Answer) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Answer>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  mockedFriendFetch.mockReturnValueOnce(promise);
  return {resolve, reject};
}

/** Ann's sessions as the server has them now. */
const ON_SERVER: Sessions = {
  recent: {start_time: 3000},
  old: {start_time: 2000},
  older: {start_time: 1000},
};

/** What the server answers a page with. */
function pageOf(
  sessionIds: string[],
  nextCursor: number | null,
): FriendSessionsPage {
  const sessions = Object.fromEntries(
    sessionIds.map(sessionId => [sessionId, ON_SERVER[sessionId]]),
  );
  return {
    sessions,
    nextCursor,
    count: sessionIds.length,
  };
}

const render = (userID = ANN, isEnabled = true) =>
  renderHook(() => useFriendSessionPages(userID, isEnabled));

type Pages = ReturnType<typeof render>['result'];
const ids = (pages: Pages) => pages.current.items.map(item => item.sessionId);

/** What the device holds of Ann: her calendar's months, and an older visit. */
const HELD: OnyxState = {
  sessions: {
    [ANN]: {
      recent: {start_time: 3000},
      hidden: {start_time: 2500},
      old: {start_time: 2000},
    },
  },
};

/** The same once a page below has been merged in. */
const WITH_OLDER: OnyxState = {
  sessions: {
    [ANN]: {...HELD.sessions?.[ANN], older: {start_time: 1000}},
  },
};

beforeEach(() => {
  jest.resetAllMocks();
  mockReconnect = undefined;
});

describe('useFriendSessionPages', () => {
  it('lists what the device holds until the top has been read', () => {
    setOnyx(HELD);
    deferPage();
    const {result} = render();

    expect(ids(result)).toEqual(['recent', 'hidden', 'old']);
    expect(result.current.items.map(item => item.isOwn)).toEqual([
      false,
      false,
      false,
    ]);
    expect(result.current.items.map(item => item.ownerID)).toEqual([
      ANN,
      ANN,
      ANN,
    ]);
    expect(result.current.hasMore).toBe(true);
  });

  it('reads the top as soon as the list shows, whatever the device holds', () => {
    setOnyx(HELD);
    deferPage();
    const {result} = render();

    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
    expect(mockedFriendFetch).toHaveBeenCalledWith(ANN, undefined, undefined);
    expect(mockedOwnFetch).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(true);
  });

  it("reads nothing while the list isn't showing, or is nobody's", () => {
    setOnyx(HELD);
    render(ANN, false);
    render('', true);

    expect(mockedFriendFetch).not.toHaveBeenCalled();
  });

  // She made `hidden` private after the device last read it. Nothing takes it
  // out of the map, and only the answer says that it's no longer hers to show.
  it('drops a session that the server no longer answers with', async () => {
    setOnyx(HELD);
    const top = deferPage();
    const {result} = render();

    await act(async () => top.resolve(pageOf(['recent', 'old'], 2000)));
    expect(ids(result)).toEqual(['recent', 'old']);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.hasMore).toBe(true);
  });

  // She took the caption off after the device last read the session. A merge
  // leaves it in the map.
  it('shows a session as the answer has it, without what is gone from it', async () => {
    setOnyx({
      sessions: {
        [ANN]: {
          recent: {start_time: 3000, caption: 'Taken back'},
          old: {start_time: 2000},
        },
      },
    });
    const top = deferPage();
    const {result} = render();
    expect(result.current.items[0].session.caption).toBe('Taken back');

    await act(async () => top.resolve(pageOf(['recent', 'old'], 2000)));
    expect(ids(result)).toEqual(['recent', 'old']);
    expect(result.current.items[0].session.caption).toBeUndefined();
  });

  it('shows what an answer brought once the device holds it', async () => {
    setOnyx(HELD);
    const top = deferPage();
    const {result, rerender} = render();

    await act(async () =>
      top.resolve(pageOf(['recent', 'old', 'older'], 1000)),
    );
    expect(ids(result)).toEqual(['recent', 'old']);

    setOnyx(WITH_OLDER);
    rerender({});
    expect(ids(result)).toEqual(['recent', 'old', 'older']);
  });

  it('reads the page below the last one, and keeps what came before', async () => {
    setOnyx(WITH_OLDER);
    const top = deferPage();
    const {result} = render();
    await act(async () => top.resolve(pageOf(['recent', 'old'], 2000)));

    const next = deferPage();
    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenLastCalledWith(ANN, 2000, undefined);
    expect(result.current.isLoading).toBe(true);

    await act(async () => next.resolve(pageOf(['older'], 500)));
    expect(ids(result)).toEqual(['recent', 'old', 'older']);
    expect(result.current.hasMore).toBe(true);
  });

  it('reads one page at a time', async () => {
    setOnyx(HELD);
    const top = deferPage();
    const {result} = render();

    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);

    await act(async () => top.resolve(pageOf(['recent'], 3000)));
    deferPage();
    act(() => result.current.loadMore());
    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
  });

  // A page is cut before her private sessions are left out of it, so it can
  // come empty with older ones still to read.
  it('reads on through pages with nothing to show, in larger pages', async () => {
    setOnyx(WITH_OLDER);
    const top = deferPage();
    const {result} = render();
    await act(async () => top.resolve(pageOf(['recent', 'old'], 2000)));

    const empty = deferPage();
    const emptyAgain = deferPage();
    const found = deferPage();
    act(() => result.current.loadMore());
    await act(async () => empty.resolve(pageOf([], 1800)));
    expect(mockedFriendFetch).toHaveBeenLastCalledWith(ANN, 1800, BIG_PAGE);
    expect(result.current.isLoading).toBe(true);

    await act(async () => emptyAgain.resolve(pageOf([], 1500)));
    expect(mockedFriendFetch).toHaveBeenLastCalledWith(ANN, 1500, BIG_PAGE);

    await act(async () => found.resolve(pageOf(['older'], 400)));
    expect(mockedFriendFetch).toHaveBeenCalledTimes(4);
    expect(result.current.isLoading).toBe(false);
    expect(ids(result)).toEqual(['recent', 'old', 'older']);
    expect(result.current.hasMore).toBe(true);
  });

  it('ends where the server says nothing is older', async () => {
    setOnyx(HELD);
    const top = deferPage();
    const {result} = render();

    await act(async () => top.resolve(pageOf(['recent', 'old'], null)));
    expect(result.current.hasMore).toBe(false);

    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
  });

  it('ends on an empty last page too', async () => {
    setOnyx(HELD);
    const top = deferPage();
    const {result} = render();
    await act(async () => top.resolve(pageOf(['recent'], 3000)));

    const last = deferPage();
    act(() => result.current.loadMore());
    await act(async () => last.resolve(pageOf([], null)));

    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.isLoading).toBe(false);
    expect(ids(result)).toEqual(['recent']);
  });

  it("keeps what the device holds when the top didn't come", async () => {
    setOnyx(HELD);
    const lost = deferPage();
    const {result, rerender} = render();

    await act(async () => lost.resolve(undefined));
    expect(result.current.hasFailed).toBe(true);
    expect(result.current.hasMore).toBe(true);
    expect(ids(result)).toEqual(['recent', 'hidden', 'old']);

    // Not asked for again by itself.
    rerender({});
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
  });

  it('asks for the top again on the next scroll to the end', async () => {
    setOnyx(HELD);
    const lost = deferPage();
    const {result} = render();
    await act(async () => lost.reject(new Error('503')));
    expect(result.current.hasFailed).toBe(true);

    const top = deferPage();
    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
    expect(mockedFriendFetch).toHaveBeenLastCalledWith(
      ANN,
      undefined,
      undefined,
    );

    await act(async () => top.resolve(pageOf(['recent', 'old'], 2000)));
    expect(result.current.hasFailed).toBe(false);
    expect(ids(result)).toEqual(['recent', 'old']);
  });

  // Without cards there's no end of the list to scroll to.
  it('asks again when the connection is back', async () => {
    setOnyx({sessions: {[ANN]: {}}});
    const lost = deferPage();
    const {result} = render();
    await act(async () => lost.resolve(undefined));
    expect(ids(result)).toEqual([]);

    deferPage();
    act(() => mockReconnect?.());
    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
    expect(mockedFriendFetch).toHaveBeenLastCalledWith(
      ANN,
      undefined,
      undefined,
    );
  });

  it('leaves a reconnect alone when nothing is missing', async () => {
    setOnyx(HELD);
    const top = deferPage();
    render();
    await act(async () => top.resolve(pageOf(['recent', 'old'], 2000)));

    act(() => mockReconnect?.());
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
  });

  it('goes on from where a run of empty pages broke off', async () => {
    setOnyx(WITH_OLDER);
    const top = deferPage();
    const {result} = render();
    await act(async () => top.resolve(pageOf(['recent', 'old'], 2000)));

    const empty = deferPage();
    const lost = deferPage();
    act(() => result.current.loadMore());
    await act(async () => empty.resolve(pageOf([], 1800)));
    await act(async () => lost.resolve(undefined));
    expect(result.current.hasFailed).toBe(true);
    expect(result.current.isLoading).toBe(false);
    expect(ids(result)).toEqual(['recent', 'old']);

    deferPage();
    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenCalledTimes(4);
    expect(mockedFriendFetch).toHaveBeenLastCalledWith(ANN, 1800, undefined);
  });

  it('stops reading on once the profile is closed', async () => {
    setOnyx(HELD);
    const top = deferPage();
    const {unmount} = render();

    unmount();
    await act(async () => top.resolve(pageOf([], 1800)));
    expect(mockedFriendFetch).toHaveBeenCalledTimes(1);
  });

  it('empties when she can no longer be read, also mid-scroll', async () => {
    setOnyx(HELD);
    const top = deferPage();
    const {result, rerender} = render();
    await act(async () => top.resolve(pageOf(['recent', 'old'], 2000)));

    // A refused read drops her sessions, and answers with no page.
    const refused = deferPage();
    act(() => result.current.loadMore());
    setOnyx({sessions: {}});
    rerender({});
    await act(async () => refused.resolve(undefined));

    expect(ids(result)).toEqual([]);
    expect(result.current.hasMore).toBe(false);
    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
  });

  // She hid her sessions and showed them again while her profile was open.
  it('starts from the top again once she can be read again', async () => {
    setOnyx(HELD);
    const top = deferPage();
    const {result, rerender} = render();
    await act(async () => top.resolve(pageOf(['recent', 'old'], null)));
    expect(result.current.hasMore).toBe(false);

    setOnyx({sessions: {}});
    rerender({});
    expect(ids(result)).toEqual([]);

    const again = deferPage();
    setOnyx(HELD);
    rerender({});
    expect(result.current.hasMore).toBe(true);
    expect(ids(result)).toEqual(['recent', 'hidden', 'old']);
    expect(mockedFriendFetch).toHaveBeenCalledTimes(2);
    expect(mockedFriendFetch).toHaveBeenLastCalledWith(
      ANN,
      undefined,
      undefined,
    );

    await act(async () => again.resolve(pageOf(['recent'], 3000)));
    expect(ids(result)).toEqual(['recent']);
  });

  // In a shared session everybody's copy has the same id.
  it("keeps her session while the user's own copy of it is being deleted", () => {
    setOnyx({...HELD, heldID: 'recent'});
    deferPage();
    const {result} = render();

    expect(ids(result)).toEqual(['recent', 'hidden', 'old']);
  });
});

describe('useProfileSessions, with the pages behind it', () => {
  const renderProfile = (userID: string, isOwn: boolean) =>
    renderHook(() => useProfileSessions(userID, isOwn, true));

  it("fills a friend's list from the top and pages it on", async () => {
    setOnyx(WITH_OLDER);
    const top = deferPage();
    const {result} = renderProfile(ANN, false);

    expect(result.current.isLoadingMore).toBe(true);
    await act(async () => top.resolve(pageOf(['recent', 'old'], 2000)));
    expect(result.current.items.map(item => item.sessionId)).toEqual([
      'recent',
      'old',
    ]);
    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.hasMore).toBe(true);

    const next = deferPage();
    act(() => result.current.loadMore());
    expect(mockedFriendFetch).toHaveBeenLastCalledWith(ANN, 2000, undefined);
    await act(async () => next.resolve(pageOf(['older'], null)));
    expect(result.current.items.map(item => item.sessionId)).toEqual([
      'recent',
      'old',
      'older',
    ]);
    expect(result.current.hasMore).toBe(false);
    expect(mockedOwnFetch).not.toHaveBeenCalled();
  });

  // Nothing of hers shows yet, and each page is asked for once.
  it("reads a friend's run of private sessions once each", async () => {
    setOnyx({sessions: {[ANN]: {older: {start_time: 1000}}}});
    const top = deferPage();
    const second = deferPage();
    const third = deferPage();
    const {result} = renderProfile(ANN, false);

    await act(async () => top.resolve(pageOf([], 2000)));
    await act(async () => second.resolve(pageOf([], 1500)));
    expect(result.current.items).toEqual([]);
    expect(result.current.isLoadingMore).toBe(true);

    await act(async () => third.resolve(pageOf(['older'], 400)));
    expect(mockedFriendFetch.mock.calls).toEqual([
      [ANN, undefined, undefined],
      [ANN, 2000, BIG_PAGE],
      [ANN, 1500, BIG_PAGE],
    ]);
    expect(result.current.items.map(item => item.sessionId)).toEqual(['older']);
    expect(result.current.isLoadingMore).toBe(false);
  });

  it("reads the user's own profile from their own sessions alone", () => {
    setOnyx({
      sessions: {
        [ME]: {
          now: {start_time: 3000, ongoing: true},
          old: {start_time: 2000},
        },
      },
    });
    mockedOwnFetch.mockReturnValue(new Promise(() => {}));
    const {result} = renderProfile(ME, true);

    expect(result.current.items.map(item => item.sessionId)).toEqual(['old']);
    expect(result.current.items[0].isOwn).toBe(true);
    expect(mockedFriendFetch).not.toHaveBeenCalled();
  });
});
