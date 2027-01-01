/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The sessions on a profile (docs/session-feed.md, 10): whose pages they come
 * from, what's left out of the user's own, and how the user's own list fills
 * itself. A friend's pages are `useFriendSessionPages.test`'s, which also runs
 * this hook with the real pages behind it.
 */
import {act, renderHook} from '@testing-library/react-native';
import type {FriendSessionPages} from '@hooks/useFriendSessionPages';
import type {OwnSessionPages} from '@hooks/useOwnSessionPages';
import useProfileSessions from '@hooks/useProfileSessions';
import type {SessionFeedItem} from '@libs/SessionFeed';

const mockLoadOwn = jest.fn();
const mockLoadFriend = jest.fn();
let mockOwnPages: OwnSessionPages;
let mockFriendPages: FriendSessionPages;
const mockUseOwnPages = jest.fn<OwnSessionPages, [string]>(() => mockOwnPages);
const mockUseFriendPages = jest.fn<FriendSessionPages, [string, boolean]>(
  () => mockFriendPages,
);
let mockReconnect: (() => void) | undefined;

jest.mock('@hooks/useOwnSessionPages', () => ({
  __esModule: true,
  default: (userID: string) => mockUseOwnPages(userID),
}));

jest.mock('@hooks/useFriendSessionPages', () => ({
  __esModule: true,
  default: (userID: string, isEnabled: boolean) =>
    mockUseFriendPages(userID, isEnabled),
}));

jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: ({onReconnect}: {onReconnect?: () => void} = {}) => {
    mockReconnect = onReconnect;
    return {isOffline: false};
  },
}));

const ME = 'me';
const ANN = 'ann';

function makeItem(
  sessionId: string,
  startTime: number,
  isOngoing = false,
): SessionFeedItem {
  return {
    ownerID: ME,
    sessionId,
    isOwn: true,
    session: {start_time: startTime, ongoing: isOngoing},
  };
}

function setOwnPages(pages: Partial<OwnSessionPages>): void {
  mockOwnPages = {
    items: [],
    hasMore: true,
    floor: undefined,
    isLoading: false,
    hasFailed: false,
    loadMore: mockLoadOwn,
    ...pages,
  };
}

function setFriendPages(pages: Partial<FriendSessionPages>): void {
  mockFriendPages = {
    items: [],
    hasMore: true,
    isLoading: false,
    hasFailed: false,
    loadMore: mockLoadFriend,
    ...pages,
  };
}

const render = (userID = ME, isOwn = true, isEnabled = true) =>
  renderHook(() => useProfileSessions(userID, isOwn, isEnabled));

beforeEach(() => {
  jest.clearAllMocks();
  mockReconnect = undefined;
  setOwnPages({});
  setFriendPages({});
});

describe("useProfileSessions, on a friend's profile", () => {
  it("reads the friend's pages, and nobody's as the user's own", () => {
    render(ANN, false);

    expect(mockUseFriendPages).toHaveBeenLastCalledWith(ANN, true);
    expect(mockUseOwnPages).toHaveBeenLastCalledWith('');
  });

  it("doesn't let the pages read while the list isn't showing", () => {
    render(ANN, false, false);
    expect(mockUseFriendPages).toHaveBeenLastCalledWith(ANN, false);
  });

  it('shows their sessions as the pages have them, a running one too', () => {
    const items = [makeItem('now', 3000, true), makeItem('old', 2000)];
    setFriendPages({items, hasMore: false});
    const {result} = render(ANN, false);

    expect(result.current.items).toBe(items);
    expect(result.current.hasMore).toBe(false);
  });

  it('says that more is loading while their pages are read', () => {
    setFriendPages({isLoading: true});
    const {result} = render(ANN, false);

    expect(result.current.isLoadingMore).toBe(true);
  });

  it("asks their pages for more, and never the user's own", () => {
    setFriendPages({items: [makeItem('recent', 3000)]});
    const {result} = render(ANN, false);

    act(() => result.current.loadMore());
    expect(mockLoadFriend).toHaveBeenCalledTimes(1);
    expect(mockLoadOwn).not.toHaveBeenCalled();
  });

  it("leaves the user's own pages alone whatever they say", () => {
    setOwnPages({hasFailed: true});
    render(ANN, false);
    act(() => mockReconnect?.());

    expect(mockLoadOwn).not.toHaveBeenCalled();
  });
});

describe("useProfileSessions, on the user's own profile", () => {
  it("reads the user's own pages, and no friend's", () => {
    render(ME, true);

    expect(mockUseOwnPages).toHaveBeenLastCalledWith(ME);
    expect(mockUseFriendPages).toHaveBeenLastCalledWith('', false);
  });

  it('leaves the running session out, as Home does', () => {
    setOwnPages({items: [makeItem('now', 3000, true), makeItem('old', 2000)]});
    const {result} = render();

    expect(result.current.items.map(({sessionId}) => sessionId)).toEqual([
      'old',
    ]);
  });

  it('looks for the latest session when the last months are empty', () => {
    render();
    expect(mockLoadOwn).toHaveBeenCalledTimes(1);
  });

  it("doesn't read anything while the list isn't showing", () => {
    render(ME, true, false);
    expect(mockLoadOwn).not.toHaveBeenCalled();
  });

  it('leaves it at what is loaded until the user scrolls to the end', () => {
    setOwnPages({items: [makeItem('recent', 3000)]});
    const {result} = render();

    expect(mockLoadOwn).not.toHaveBeenCalled();
    expect(result.current.isLoadingMore).toBe(false);

    act(() => result.current.loadMore());
    expect(mockLoadOwn).toHaveBeenCalledTimes(1);
    expect(result.current.isLoadingMore).toBe(true);
    expect(mockLoadFriend).not.toHaveBeenCalled();
  });

  // The page held only the session that's still running.
  it('reads on while a page has brought nothing to show', () => {
    setOwnPages({items: [makeItem('recent', 3000)]});
    const {result, rerender} = render();
    act(() => result.current.loadMore());
    expect(mockLoadOwn).toHaveBeenCalledTimes(1);

    setOwnPages({items: [makeItem('recent', 3000)], isLoading: true});
    rerender({});
    expect(mockLoadOwn).toHaveBeenCalledTimes(1);

    // It came, and the list is as long as it was.
    setOwnPages({items: [makeItem('recent', 3000)]});
    rerender({});
    expect(mockLoadOwn).toHaveBeenCalledTimes(2);

    // The next one brought a session. That's what was asked for.
    setOwnPages({items: [makeItem('recent', 3000), makeItem('old', 1000)]});
    rerender({});
    expect(mockLoadOwn).toHaveBeenCalledTimes(2);
    expect(result.current.isLoadingMore).toBe(false);
  });

  it("doesn't ask again by itself for a page that didn't come", () => {
    setOwnPages({items: [makeItem('recent', 3000)]});
    const {result, rerender} = render();
    act(() => result.current.loadMore());

    setOwnPages({items: [makeItem('recent', 3000)], hasFailed: true});
    rerender({});
    expect(mockLoadOwn).toHaveBeenCalledTimes(1);
    expect(result.current.isLoadingMore).toBe(false);

    // The next scroll to the end does.
    act(() => result.current.loadMore());
    expect(mockLoadOwn).toHaveBeenCalledTimes(2);
  });

  // Without cards there's no end of the list to scroll to.
  it('asks again for it when the connection is back', () => {
    setOwnPages({hasFailed: true});
    render();
    expect(mockLoadOwn).not.toHaveBeenCalled();

    act(() => mockReconnect?.());
    expect(mockLoadOwn).toHaveBeenCalledTimes(1);
  });

  it('leaves a reconnect alone when nothing is missing', () => {
    setOwnPages({items: [makeItem('recent', 3000)]});
    render();

    act(() => mockReconnect?.());
    expect(mockLoadOwn).not.toHaveBeenCalled();
  });

  it('stops at the end', () => {
    setOwnPages({items: [makeItem('recent', 3000)], hasMore: false});
    const {result} = render();

    act(() => result.current.loadMore());
    expect(mockLoadOwn).not.toHaveBeenCalled();
    expect(result.current.hasMore).toBe(false);
    expect(result.current.isLoadingMore).toBe(false);
  });
});
