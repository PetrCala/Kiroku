/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Home around the feed (docs/session-feed.md, 8.2): the button that counts the
 * new ones on a short screen, the one back to the top, when friends are read
 * again, that an empty feed shows nothing, which card an entry gets, and what
 * the list says at its end. The cards are in `SessionFeedCard.test` and
 * `JoinedFeedCard.test`, and exactly when the button back to the top shows is in
 * `SessionFeedBackToTop.test`.
 */
import React from 'react';
import {StyleSheet, View as HomeHeader} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import SessionFeed from '@components/SessionFeed';
import {getFeedEntryType} from '@components/SessionFeed/feedList';
import type {JoinedFeedCardProps} from '@components/SessionFeed/JoinedFeedCard';
import {
  getHomeRowKey,
  getHomeRowType,
  SUGGESTIONS_ROW,
} from '@components/SessionFeed/suggestionsRow';
import type {SessionFeedState} from '@hooks/useSessionFeed';
import {getFeedEntryItems} from '@libs/SessionFeed';
import type {
  FeedEntry,
  JoinedFeedItem,
  SessionFeedItem,
} from '@libs/SessionFeed';
import Navigation from '@libs/Navigation/Navigation';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@hooks/useSessionFeed', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useNewFeedItems', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useNetwork', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useFriendSuggestions', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => ({}),
}));
jest.mock('@react-navigation/native', () => {
  const {useEffect} = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
  }>('react');
  return {
    __esModule: true,
    useIsFocused: () => true,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

// The tab's side of it is in `useScrollToTopOnTabPress.test`.
let mockTapHomeTab: () => void;
jest.mock('@hooks/useScrollToTopOnTabPress', () => ({
  __esModule: true,
  default: (
    listRef: {current: {scrollToOffset: (params: unknown) => void} | null},
    onStart: () => void,
  ) => {
    mockTapHomeTab = () => {
      onStart();
      listRef.current?.scrollToOffset({offset: 0, animated: true});
    };
    return mockTapHomeTab;
  },
}));

const mockScrollToOffset = jest.fn();
// The list's contract without its windowing: header, rows, footer.
jest.mock('@shopify/flash-list', () => {
  const ReactActual = jest.requireActual<{
    useImperativeHandle: (ref: unknown, create: () => unknown) => void;
  }>('react');
  const {ScrollView} = jest.requireActual<{
    ScrollView: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    FlashList: ({
      ref,
      data,
      renderItem,
      keyExtractor,
      ListHeaderComponent,
      ListFooterComponent,
      onLayout,
      onScroll,
      onScrollBeginDrag,
      onScrollEndDrag,
      onMomentumScrollBegin,
      onMomentumScrollEnd,
      onRefresh,
      onViewableItemsChanged,
      maintainVisibleContentPosition,
    }: {
      ref: unknown;
      data?: unknown[];
      renderItem: (info: {item: unknown}) => React.ReactNode;
      keyExtractor: (item: unknown) => string;
      ListHeaderComponent: React.ReactNode;
      ListFooterComponent: React.ReactNode;
      onLayout: unknown;
      onScroll: unknown;
      onScrollBeginDrag: unknown;
      onScrollEndDrag: unknown;
      onMomentumScrollBegin: unknown;
      onMomentumScrollEnd: unknown;
      onRefresh: unknown;
      onViewableItemsChanged: unknown;
      maintainVisibleContentPosition: unknown;
    }) => {
      ReactActual.useImperativeHandle(ref, () => ({
        scrollToOffset: mockScrollToOffset,
      }));
      return (
        <ScrollView
          testID="list"
          onLayout={onLayout}
          onScroll={onScroll}
          onScrollBeginDrag={onScrollBeginDrag}
          onScrollEndDrag={onScrollEndDrag}
          onMomentumScrollBegin={onMomentumScrollBegin}
          onMomentumScrollEnd={onMomentumScrollEnd}
          onRefresh={onRefresh}
          onViewableItemsChanged={onViewableItemsChanged}
          maintainVisibleContentPosition={maintainVisibleContentPosition}>
          {ListHeaderComponent}
          {data?.map(item => (
            <ScrollView key={keyExtractor(item)}>
              {renderItem({item})}
            </ScrollView>
          ))}
          {ListFooterComponent}
        </ScrollView>
      );
    },
  };
});
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, PressableWithFeedback: Pressable};
});
jest.mock('@components/SessionFeed/SessionFeedCard', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({item}: {item: {sessionId: string}}) => (
      <View testID={`card-${item.sessionId}`} />
    ),
  };
});
jest.mock('@components/FriendSuggestions/FriendSuggestionsRow', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <View testID="card-suggestions" />};
});
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({ArrowUp: null}));
const mockJoinedCard = jest.fn<void, [JoinedFeedCardProps]>();
jest.mock('@components/SessionFeed/JoinedFeedCard', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: (props: JoinedFeedCardProps) => {
      mockJoinedCard(props);
      return <View testID={`joint-card-${props.joinedID}`} />;
    },
  };
});
const mockMenu = jest.fn();
jest.mock('@components/SessionFeed/SessionFeedMenu', () => ({
  __esModule: true,
  default: (props: unknown) => {
    mockMenu(props);
    return null;
  },
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@components/SessionFeed/openFeedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/SessionFeed/NewSessionsButton', () => {
  const {Text: ActualText} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      isVisible,
      onPress,
    }: {
      isVisible: boolean;
      onPress: () => void;
    }) => (
      <ActualText testID="new-button" onPress={onPress}>
        {isVisible ? 'shown' : 'faded'}
      </ActualText>
    ),
  };
});

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
);
const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;

let clock = 0;
const refresh = jest.fn(() => Promise.resolve());
const loadMore = jest.fn();
const markSeen = jest.fn();
const markAllSeen = jest.fn();

const makeItem = (sessionId: string): SessionFeedItem => ({
  ownerID: 'ann',
  sessionId,
  isOwn: false,
  session: {start_time: 1000},
});

/** Sessions of these two, had together. The first one is the user's own. */
const makeJoined = (joinedID: string): JoinedFeedItem => ({
  joinedID,
  parts: [
    {...makeItem(`${joinedID}-own`), ownerID: 'me', isOwn: true, joinedID},
    {...makeItem(`${joinedID}-ann`), joinedID},
  ],
});

function setFeed(feed: Partial<SessionFeedState> = {}, newCount = 0) {
  const entries: FeedEntry[] = feed.entries ?? [makeItem('s1')];
  mockOf('@hooks/useSessionFeed').mockReturnValue({
    entries,
    items: entries.flatMap(getFeedEntryItems),
    friendItems: [makeItem('s1')],
    friendIDs: ['ann'],
    hasLoadedFriends: true,
    hasMore: false,
    isLoadingMore: false,
    loadMore,
    refresh,
    ...feed,
  });
  mockOf('@hooks/useNewFeedItems').mockReturnValue({
    count: newCount,
    isWholePage: false,
    ownerIDs: ['ann'],
    markSeen,
    markAllSeen,
  });
}

/** How many people there are to suggest. The people are in `FriendSuggestions`. */
function setSuggestions(count: number) {
  mockOf('@hooks/useFriendSuggestions').mockReturnValue({
    people: Array.from({length: count}, (_, index) => ({
      userID: `p${index}`,
    })),
    getOffset: () => 0,
    onScrolled: jest.fn(),
    onUse: jest.fn(),
  });
}

const feed = (isReady = true, areSuggestionsAllowed = true) => (
  <SessionFeed
    userID="me"
    header={<HomeHeader testID="calendar" />}
    isReady={isReady}
    areSuggestionsAllowed={areSuggestionsAllowed}
    contentContainerStyle={undefined}
    floatingButtonBottom={20}
  />
);

/** Give the list a height and start the feed at `y`: the first card is 16 on. */
function layOut(height: number, y: number) {
  fireEvent(screen.getByTestId('list'), 'layout', {
    nativeEvent: {layout: {height}},
  });
  fireEvent(screen.getByTestId('session-feed-gap'), 'layout', {
    nativeEvent: {layout: {x: 0, y, width: 375, height: 16}},
  });
}

const SCREEN_HEIGHT = 600;

/** Ten screens of feed, unless it's told otherwise. */
const scrollTo = (y: number, contentHeight = 10 * SCREEN_HEIGHT) =>
  fireEvent(screen.getByTestId('list'), 'scroll', {
    nativeEvent: {
      contentOffset: {y},
      contentSize: {height: contentHeight},
      layoutMeasurement: {height: SCREEN_HEIGHT},
    },
  });

/** What `useNetwork` or `useAppFocusEvent` was last given to call. */
const lastArgument = <TArgument,>(path: string) => {
  const call = mockOf(path).mock.lastCall as unknown[] | undefined;
  return call?.at(0) as TArgument;
};

beforeEach(() => {
  jest.clearAllMocks();
  clock = Date.UTC(2026, 11, 15, 18);
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  mockOf('@hooks/useTheme').mockReturnValue(theme);
  mockOf('@hooks/useThemeStyles').mockReturnValue(createStyles(theme));
  mockOf('@hooks/useNetwork').mockReturnValue({isOffline: false});
  setFeed();
  setSuggestions(0);
});
afterEach(() => jest.restoreAllMocks());

describe('SessionFeed', () => {
  it('puts the cards below what Home had, with a gap', () => {
    render(feed());
    expect(screen.getByTestId('calendar')).toBeTruthy();
    expect(screen.getByTestId('session-feed-gap')).toBeTruthy();
    expect(screen.getByTestId('card-s1')).toBeTruthy();
  });

  // The list has no padding of its own, for the suggestions' sake. Whoever takes
  // it from the rest moves Home to the edges of the screen, flag or no flag.
  it('keeps everything but the suggestions off the edges', () => {
    setFeed({entries: [makeItem('s1'), makeJoined('j1')]});
    setSuggestions(3);
    render(feed());
    const getSidePadding = (testID: string) => {
      let padding = 0;
      let element = screen.getByTestId(testID).parent;
      while (element && element.props.testID !== 'list') {
        if (typeof element.type === 'string') {
          const style = StyleSheet.flatten(
            element.props.style as StyleProp<ViewStyle>,
          );
          padding += Number(style?.paddingHorizontal ?? 0);
        }
        element = element.parent;
      }
      return padding;
    };
    expect(getSidePadding('calendar')).toBe(16);
    expect(getSidePadding('card-s1')).toBe(16);
    expect(getSidePadding('joint-card-j1')).toBe(16);
    expect(getSidePadding('session-feed-end')).toBe(16);
    expect(getSidePadding('card-suggestions')).toBe(0);
  });

  it('keeps to the header until its data is in', () => {
    render(feed(false));
    expect(screen.getByTestId('calendar')).toBeTruthy();
    expect(screen.queryByTestId('session-feed-gap')).toBeNull();
    expect(screen.queryByTestId('card-s1')).toBeNull();
    expect(screen.queryByText('homeScreen.feed.end')).toBeNull();
  });

  it('remembers the cards that were on screen', () => {
    render(feed());
    const item = makeItem('s1');
    fireEvent(screen.getByTestId('list'), 'viewableItemsChanged', {
      viewableItems: [{item}],
    });
    expect(markSeen).toHaveBeenCalledWith([item]);
  });

  it.each<[string, Partial<SessionFeedState>]>([
    ['with everything read', {}],
    ['while the first page is read', {hasMore: true, isLoadingMore: true}],
    ['when nothing could be read', {hasMore: true}],
    ['without friends', {friendIDs: [], hasLoadedFriends: false}],
  ])('adds nothing to Home when it is empty, %s', (_name, state) => {
    setFeed({entries: [], friendItems: [], ...state});
    render(feed());
    expect(screen.getByTestId('calendar')).toBeTruthy();
    expect(screen.queryByTestId('session-feed-gap')).toBeNull();
    expect(screen.queryByTestId('session-feed-loading')).toBeNull();
    expect(screen.queryByTestId('new-button')).toBeNull();
    expect(within(screen.getByTestId('list')).queryAllByText(/./)).toHaveLength(
      0,
    );
  });

  it('can still be pulled when it is empty', async () => {
    setFeed({entries: [], friendItems: []});
    render(feed());
    refresh.mockClear();
    await act(async () => {
      fireEvent(screen.getByTestId('list'), 'refresh');
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

// docs/friend-suggestions.md, 4 and 7.
describe('the row of friend suggestions', () => {
  const sessions = (count: number) =>
    Array.from({length: count}, (_, index) => makeItem(`s${index + 1}`));
  const getOrder = () =>
    screen
      .getAllByTestId(/^(joint-)?card-/)
      .map(({props}) => String(props.testID));
  /** What the hook was last told: that the row is in view, or not. */
  const isOnScreen = () =>
    (
      mockOf('@hooks/useFriendSuggestions').mock.lastCall as
        unknown[] | undefined
    )?.at(2);
  const comeIntoView = (first: number, items: unknown[]) =>
    fireEvent(screen.getByTestId('list'), 'viewableItemsChanged', {
      viewableItems: items.map((item, index) => ({item, index: first + index})),
    });

  it.each([
    [0, ['card-suggestions']],
    [1, ['card-s1', 'card-suggestions']],
    [2, ['card-s1', 'card-s2', 'card-suggestions']],
    [
      5,
      [
        'card-s1',
        'card-s2',
        'card-suggestions',
        'card-s3',
        'card-s4',
        'card-s5',
      ],
    ],
  ])('has its place with %d sessions', (count, order) => {
    setFeed({entries: sessions(count)});
    setSuggestions(3);
    render(feed());
    expect(getOrder()).toEqual(order);
    expect(screen.getByTestId('session-feed-gap')).toBeTruthy();
    // The end of the feed is about sessions.
    expect(screen.queryAllByTestId('session-feed-end')).toHaveLength(
      count > 0 ? 1 : 0,
    );
  });

  it.each([0, 1, 5])('leaves no trace without people, %d sessions', count => {
    setFeed({entries: sessions(count)});
    render(feed());
    expect(screen.queryByTestId('card-suggestions')).toBeNull();
    expect(screen.queryAllByTestId('session-feed-gap')).toHaveLength(
      count > 0 ? 1 : 0,
    );
  });

  it('waits with the rest of the feed', () => {
    setSuggestions(3);
    render(feed(false));
    expect(screen.queryByTestId('card-suggestions')).toBeNull();
  });

  it('isn’t pushed down by sessions still on their way', () => {
    setSuggestions(3);
    setFeed({entries: sessions(1), hasMore: true});
    const view = render(feed());
    expect(getOrder()).toEqual(['card-s1']);

    setFeed({entries: sessions(2), hasMore: true});
    view.rerender(feed());
    expect(getOrder()).toEqual(['card-s1', 'card-s2', 'card-suggestions']);
  });

  it('doesn’t wait for them offline', () => {
    mockOf('@hooks/useNetwork').mockReturnValue({isOffline: true});
    setSuggestions(3);
    setFeed({entries: sessions(1), hasMore: true});
    render(feed());
    expect(getOrder()).toEqual(['card-s1', 'card-suggestions']);
  });

  it('is no session to have seen, and is seen when it’s in view', () => {
    setFeed({entries: sessions(2)});
    setSuggestions(3);
    render(feed());
    expect(isOnScreen()).toBe(false);

    comeIntoView(1, [makeItem('s2'), SUGGESTIONS_ROW]);
    expect(markSeen).toHaveBeenLastCalledWith([makeItem('s2')]);
    expect(isOnScreen()).toBe(true);

    comeIntoView(0, [makeItem('s1')]);
    expect(isOnScreen()).toBe(false);
    comeIntoView(0, []);
    expect(isOnScreen()).toBe(false);
  });

  // Sessions had together are one card of the feed, however many were there.
  it('counts sessions had together as one', () => {
    const joined = makeJoined('j1');
    setSuggestions(3);
    setFeed({entries: [joined], hasMore: true});
    const view = render(feed());
    // Two sessions, but one card. The next one is still on its way.
    expect(getOrder()).toEqual(['joint-card-j1']);

    setFeed({entries: [joined, makeItem('s1'), makeItem('s2')]});
    view.rerender(feed());
    expect(getOrder()).toEqual([
      'joint-card-j1',
      'card-s1',
      'card-suggestions',
      'card-s2',
    ]);
    comeIntoView(0, [joined, makeItem('s1')]);
    expect(isOnScreen()).toBe(false);
    comeIntoView(0, [joined, makeItem('s1'), SUGGESTIONS_ROW]);
    expect(isOnScreen()).toBe(true);
    expect(markSeen).toHaveBeenLastCalledWith([joined, makeItem('s1')]);
  });

  // The list says which rows are in view when their places change. It says
  // nothing when a row takes the place of another.
  it('is in view as soon as it’s put where one was', () => {
    setSuggestions(3);
    setFeed({entries: sessions(1), hasMore: true});
    const view = render(feed());
    comeIntoView(0, [makeItem('s1')]);
    expect(isOnScreen()).toBe(false);

    setFeed({entries: sessions(5)});
    view.rerender(feed());
    comeIntoView(1, [makeItem('s2'), makeItem('s3')]);
    expect(isOnScreen()).toBe(true);

    // It moves up as sessions go, and out of the same view.
    setFeed({entries: []});
    view.rerender(feed());
    expect(isOnScreen()).toBe(false);
  });

  // A cell of its own, never a session's drawn over.
  it('shares neither key nor type with a session', () => {
    const rows = [SUGGESTIONS_ROW, makeItem('s1'), makeJoined('j1')];
    expect(new Set(rows.map(getHomeRowKey)).size).toBe(3);
    expect(new Set(rows.map(getHomeRowType)).size).toBe(3);
  });

  // With the place unknown there's no row, though its index may be in view.
  it('isn’t in view while it waits for its place', () => {
    setSuggestions(3);
    setFeed({entries: sessions(5)});
    const view = render(feed());
    comeIntoView(0, [makeItem('s1'), makeItem('s2'), SUGGESTIONS_ROW]);
    expect(isOnScreen()).toBe(true);

    setFeed({entries: sessions(1), hasMore: true});
    view.rerender(feed());
    expect(isOnScreen()).toBe(false);

    setFeed({entries: sessions(5)});
    view.rerender(feed(false));
    expect(isOnScreen()).toBe(false);
  });

  // The list says nothing new when only this changes.
  it('is in view as soon as it’s allowed, and never before', () => {
    setSuggestions(3);
    setFeed({entries: sessions(5)});
    const view = render(feed(true, false));
    comeIntoView(0, [makeItem('s1'), makeItem('s2'), makeItem('s3')]);
    expect(isOnScreen()).toBe(false);
    view.rerender(feed());
    expect(isOnScreen()).toBe(true);

    // The user scrolls on while it's away.
    view.rerender(feed(true, false));
    expect(isOnScreen()).toBe(false);
    comeIntoView(3, [makeItem('s4'), makeItem('s5')]);
    view.rerender(feed());
    expect(isOnScreen()).toBe(false);
  });

  it('doesn’t render the feed again for rows that change nothing', () => {
    // Asked once in each render.
    const countRenders = () =>
      mockOf('@hooks/useFriendSuggestions').mock.calls.length;
    setFeed({entries: sessions(5)});
    const view = render(feed(true, false));
    const before = countRenders();
    comeIntoView(0, [makeItem('s1')]);
    comeIntoView(1, [makeItem('s2'), makeItem('s3')]);
    expect(countRenders()).toBe(before);
    expect(markSeen).toHaveBeenCalledTimes(2);

    view.rerender(feed());
    comeIntoView(1, [makeItem('s2'), makeItem('s3'), makeItem('s4')]);
    const settled = countRenders();
    comeIntoView(1, [makeItem('s2'), makeItem('s5'), makeItem('s4')]);
    comeIntoView(1, [makeItem('s2'), makeItem('s3'), makeItem('s4')]);
    expect(countRenders()).toBe(settled);
    expect(markSeen).toHaveBeenCalledTimes(5);
  });

  it('is asked about only when Home has a place for it', () => {
    render(feed());
    expect(mockOf('@hooks/useFriendSuggestions')).toHaveBeenLastCalledWith(
      'me',
      true,
      false,
    );
  });
});

describe('sessions had together', () => {
  const joined = makeJoined('j1');
  const showMixed = () => {
    setFeed({entries: [makeItem('s1'), joined, makeItem('s2')]});
    render(feed());
  };

  it('are one card among the ordinary ones', () => {
    showMixed();
    expect(
      screen
        .getAllByTestId(/card-/)
        .map(({props}) => (props as {testID: string}).testID),
    ).toEqual(['card-s1', 'joint-card-j1', 'card-s2']);
    expect(
      mockJoinedCard.mock.lastCall?.[0].people.map(({item}) => item),
    ).toEqual(joined.parts);
  });

  it('lead to their page', () => {
    showMixed();
    mockJoinedCard.mock.lastCall?.[0].onOpenJoined('j1');
    expect(Navigation.navigate).toHaveBeenCalledWith('joined/j1');
  });

  it('are remembered as one, once on screen', () => {
    showMixed();
    fireEvent(screen.getByTestId('list'), 'viewableItemsChanged', {
      viewableItems: [{item: joined}],
    });
    expect(markSeen).toHaveBeenCalledWith([joined]);
  });

  it("open the menu of the user's own one, with the way out", () => {
    showMixed();
    act(() => mockJoinedCard.mock.lastCall?.[0].onOpenMenu(joined.parts[0]));
    expect(mockMenu).toHaveBeenLastCalledWith(
      expect.objectContaining({
        item: joined.parts[0],
        isOnJoinedCard: true,
        isVisible: true,
      }),
    );
  });

  it('are never recycled as an ordinary card, nor with a photo as without', () => {
    const photos = {
      p1: {path: 'p', w: 1, h: 1, added_at: 1, added_by: 'ann'},
    };
    const withPhoto = (item: SessionFeedItem): SessionFeedItem => ({
      ...item,
      session: {...item.session, photos},
    });
    const types = [
      makeItem('s1'),
      withPhoto(makeItem('s2')),
      joined,
      {...joined, parts: [joined.parts[0], withPhoto(joined.parts[1])]},
    ].map(getFeedEntryType);
    expect(new Set(types).size).toBe(4);
  });
});

describe('scrolling', () => {
  // On iOS a list that switches this while it's mounted jumps back to the top.
  it('never switches how the list keeps its position', () => {
    render(feed());
    layOut(700, 520);
    const getPosition = (): unknown =>
      screen.getByTestId('list').props.maintainVisibleContentPosition;
    const atTop = getPosition();
    expect(atTop).toEqual({disabled: true});

    [600, 100, 600, 0].forEach(y => {
      scrollTo(y);
      expect(getPosition()).toBe(atTop);
    });
  });
});

describe('the floating "new" button', () => {
  it('shows when the first card is below the screen, and fades on a scroll', () => {
    setFeed({}, 3);
    render(feed());
    layOut(550, 520);
    expect(screen.getByTestId('new-button')).toHaveTextContent('shown');

    scrollTo(24);
    expect(screen.getByTestId('new-button')).toHaveTextContent('shown');
    scrollTo(25);
    expect(screen.getByTestId('new-button')).toHaveTextContent('faded');
  });

  // The first card's top row ends at 520 + 16 + its height, so on a screen 100
  // shorter than that it takes 100 of scrolling to see it.
  const layOutFeedBelow = (distance: number) =>
    layOut(
      520 + 16 + createStyles(theme).sessionFeedWho.height - distance,
      520,
    );

  it('returns when the user turns back before the feed', () => {
    setFeed({}, 3);
    render(feed());
    layOutFeedBelow(100);
    scrollTo(100);
    expect(markAllSeen).not.toHaveBeenCalled();
    scrollTo(0);
    expect(screen.getByTestId('new-button')).toHaveTextContent('shown');
  });

  it('is gone once the user got to the feed, until they come again', () => {
    setFeed({}, 3);
    render(feed());
    layOutFeedBelow(100);
    scrollTo(101);
    expect(markAllSeen).toHaveBeenCalled();
    scrollTo(0);
    expect(screen.getByTestId('new-button')).toHaveTextContent('faded');

    // Whether any are new then is up to useNewFeedItems.
    act(() => lastArgument<() => void>('@hooks/useAppFocusEvent')());
    expect(screen.getByTestId('new-button')).toHaveTextContent('shown');
  });

  it('takes a real scroll to dismiss when the first card is only just hidden', () => {
    setFeed({}, 3);
    render(feed());
    layOutFeedBelow(1);
    scrollTo(24);
    scrollTo(0);
    expect(markAllSeen).not.toHaveBeenCalled();
    expect(screen.getByTestId('new-button')).toHaveTextContent('shown');

    scrollTo(25);
    scrollTo(0);
    expect(markAllSeen).toHaveBeenCalled();
    expect(screen.getByTestId('new-button')).toHaveTextContent('faded');
  });

  it('scrolls to the first card, with the gap above it', () => {
    setFeed({}, 3);
    render(feed());
    layOut(550, 520);
    fireEvent.press(screen.getByTestId('new-button'));
    expect(mockScrollToOffset).toHaveBeenCalledWith({
      offset: 520,
      animated: true,
    });
  });

  it('goes by whether the top row of the first card fits', () => {
    const cardTop = 520 + 16;
    const topRow = createStyles(theme).sessionFeedWho.height;
    setFeed({}, 3);
    render(feed());
    layOut(cardTop + topRow - 1, 520);
    expect(screen.getByTestId('new-button')).toBeTruthy();
    layOut(cardTop + topRow, 520);
    expect(screen.queryByTestId('new-button')).toBeNull();
  });

  it('stays away when the first card fits, or nothing is new', () => {
    setFeed({}, 3);
    const {rerender} = render(feed());
    layOut(700, 520);
    expect(screen.queryByTestId('new-button')).toBeNull();

    setFeed({}, 0);
    rerender(feed());
    layOut(550, 520);
    expect(screen.queryByTestId('new-button')).toBeNull();
  });
});

describe('the button back to the top', () => {
  const HIDDEN = {includeHiddenElements: true};
  const getButton = () =>
    screen.getByTestId('session-feed-back-to-top', HIDDEN);
  /** Whether a screen reader finds it, which goes with whether it shows. */
  const isShown = () =>
    screen.queryByRole('button', {name: 'homeScreen.feed.backToTop'}) !== null;
  /** Down to five screens and back up by a finger's width. */
  const turnBackDeepInFeed = () => {
    scrollTo(5 * SCREEN_HEIGHT);
    scrollTo(5 * SCREEN_HEIGHT - 100);
  };
  // The end of the list has a button of the same name.
  beforeEach(() => setFeed({hasMore: true}));

  it('shows once the user turns back up, and goes as they read on', () => {
    render(feed());
    scrollTo(5 * SCREEN_HEIGHT);
    expect(isShown()).toBe(false);
    scrollTo(5 * SCREEN_HEIGHT - 100);
    expect(isShown()).toBe(true);
    expect(getButton().props.tabIndex).toBe(0);
    scrollTo(5 * SCREEN_HEIGHT);
    expect(isShown()).toBe(false);
    expect(getButton().props.tabIndex).toBe(-1);
  });

  it('goes to the top, and is gone before the list is there', () => {
    render(feed());
    turnBackDeepInFeed();
    fireEvent.press(getButton());
    expect(mockScrollToOffset).toHaveBeenCalledWith({
      offset: 0,
      animated: true,
    });
    expect(isShown()).toBe(false);
    [2000, 1000, 0].forEach(y => {
      scrollTo(y);
      expect(isShown()).toBe(false);
    });
  });

  it('doesn’t come up on the way that the Home tab takes to the top', () => {
    render(feed());
    scrollTo(5 * SCREEN_HEIGHT);
    act(() => mockTapHomeTab());
    [2800, 2000, 1000, 0].forEach(y => {
      scrollTo(y);
      expect(isShown()).toBe(false);
    });
    // The next visit to the depths starts over.
    turnBackDeepInFeed();
    expect(isShown()).toBe(true);
  });

  it('doesn’t come up on a tap on the status bar of an iPhone', () => {
    const list = () => screen.getByTestId('list');
    render(feed());
    fireEvent(list(), 'scrollBeginDrag');
    scrollTo(2000);
    fireEvent(list(), 'scrollEndDrag');
    fireEvent(list(), 'momentumScrollBegin');
    scrollTo(3000);
    fireEvent(list(), 'momentumScrollEnd');
    // iOS moves the list by itself: no drag, no momentum.
    [2800, 2000, 1000].forEach(y => {
      scrollTo(y);
      expect(isShown()).toBe(false);
    });
  });

  // Android reports momentum for these scrolls too, not only after a flick.
  it.each([
    ['its own press', () => fireEvent.press(getButton())],
    ['the Home tab', () => act(() => mockTapHomeTab())],
  ])('stays away on Android while the list goes up after %s', (_name, go) => {
    const list = () => screen.getByTestId('list');
    render(feed());
    scrollTo(5 * SCREEN_HEIGHT);
    fireEvent(list(), 'scrollBeginDrag');
    scrollTo(5 * SCREEN_HEIGHT - 100);
    expect(isShown()).toBe(true);
    fireEvent(list(), 'scrollEndDrag');
    go();
    fireEvent(list(), 'momentumScrollBegin');
    [2800, 2000, 1000].forEach(y => {
      scrollTo(y);
      expect(isShown()).toBe(false);
    });
  });

  it('comes up on a flick, after the finger is off', () => {
    const list = () => screen.getByTestId('list');
    render(feed());
    scrollTo(3000);
    fireEvent(list(), 'scrollBeginDrag');
    scrollTo(2990);
    fireEvent(list(), 'scrollEndDrag');
    fireEvent(list(), 'momentumScrollBegin');
    scrollTo(2700);
    expect(isShown()).toBe(true);
  });

  it('leaves the end of the feed to the button there', () => {
    setFeed({hasMore: false});
    render(feed());
    const end = 9 * SCREEN_HEIGHT;
    const footer = screen.getByTestId('session-feed-end').parent;
    if (!footer) {
      throw new Error('The end of the feed has no parent');
    }
    fireEvent(footer, 'layout', {nativeEvent: {layout: {height: 200}}});
    const countButtons = () =>
      screen.getAllByRole('button', {name: 'homeScreen.feed.backToTop'}).length;
    scrollTo(end);
    scrollTo(end - 199);
    expect(countButtons()).toBe(1);
    scrollTo(end - 200);
    expect(countButtons()).toBe(2);
  });

  it('never shows on a short Home', () => {
    render(feed());
    const contentHeight = 2 * SCREEN_HEIGHT;
    [0, SCREEN_HEIGHT, SCREEN_HEIGHT / 2, 0].forEach(y => {
      scrollTo(y, contentHeight);
      expect(isShown()).toBe(false);
    });
  });

  it.each<[string, Partial<SessionFeedState>, boolean]>([
    ['without a session', {entries: [], friendItems: []}, true],
    ['before Home is ready', {}, false],
  ])('isn’t there %s', (_name, state, isReady) => {
    setFeed(state);
    render(feed(isReady));
    expect(screen.queryByTestId('session-feed-back-to-top', HIDDEN)).toBeNull();
  });
});

describe('the end of the list', () => {
  it('says so and goes back to the top', () => {
    render(feed());
    expect(screen.getByText('homeScreen.feed.end')).toBeTruthy();
    fireEvent.press(screen.getByText('homeScreen.feed.backToTop'));
    expect(mockScrollToOffset).toHaveBeenCalledWith({
      offset: 0,
      animated: true,
    });
  });

  it('is not there while anybody has older sessions', () => {
    setFeed({hasMore: true});
    const {rerender} = render(feed());
    expect(screen.queryByText('homeScreen.feed.end')).toBeNull();
    expect(screen.queryByTestId('session-feed-loading')).toBeNull();

    setFeed({hasMore: true, isLoadingMore: true});
    rerender(feed());
    expect(screen.getByTestId('session-feed-loading')).toBeTruthy();
  });
});

describe('reading friends again', () => {
  const comeBack = () =>
    act(() => lastArgument<() => void>('@hooks/useAppFocusEvent')());

  it('reads them once on arrival', () => {
    render(feed());
    const onArrival = refresh.mock.calls.length;
    expect(onArrival).toBeGreaterThan(0);

    // Back within the minute: what's there is new enough.
    comeBack();
    expect(refresh).toHaveBeenCalledTimes(onArrival);

    clock += CONST.SESSION_FEED_REFRESH_INTERVAL;
    comeBack();
    expect(refresh).toHaveBeenCalledTimes(onArrival + 1);
  });

  it('reads them on a pull and when the connection is back, however soon', async () => {
    render(feed());
    refresh.mockClear();
    await act(async () => {
      fireEvent(screen.getByTestId('list'), 'refresh');
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    act(() =>
      lastArgument<{onReconnect: () => void}>(
        '@hooks/useNetwork',
      ).onReconnect(),
    );
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('reads them when somebody is added', () => {
    const {rerender} = render(feed());
    refresh.mockClear();
    setFeed({friendIDs: ['ann', 'bob']});
    rerender(feed());
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
