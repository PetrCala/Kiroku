/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Home around the feed (docs/session-feed.md, 8.2): the button that counts the
 * new ones on a short screen, the one back to the top, when friends are read
 * again, that an empty feed shows nothing, which card an entry gets, and what
 * the list says at its end, and what a session gets that lands while the feed
 * is in view. The cards are in `SessionFeedCard.test` and `JoinedFeedCard.test`,
 * exactly when the button back to the top shows is in
 * `SessionFeedBackToTop.test`, what counts as landing in `feedArrival.test`, and
 * how a cell glides in `SessionFeedCell.test`.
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
import {
  ARRIVAL_DRAW_DISTANCE,
  ARRIVAL_FADE_DELAY,
  ARRIVAL_LIFETIME,
  DRAW_DISTANCE,
} from '@components/SessionFeed/feedArrival';
import {getFeedEntryType} from '@components/SessionFeed/feedList';
import type {JoinedFeedCardProps} from '@components/SessionFeed/JoinedFeedCard';
import {
  getHomeRowKey,
  getHomeRowType,
  SUGGESTIONS_ROW,
} from '@components/SessionFeed/suggestionsRow';
import type {SessionFeedState} from '@hooks/useSessionFeed';
import * as HomeLook from '@libs/Plus/homeLook';
import type {PlusAdId} from '@libs/Plus/plan';
import {feedAdPositions} from '@libs/Plus/nudges';
import resolvePlan from '@libs/Plus/resolvePlan';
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
let mockIsReducedMotion = false;
/** Every wait before an animation, in the order they were asked for. */
const mockDelays: number[] = [];
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<Record<string, unknown>>(
    'react-native-reanimated/mock',
  ),
  createAnimatedPropAdapter: jest.fn,
  useReducedMotion: () => mockIsReducedMotion,
  withDelay: (delay: number, next: unknown) => {
    mockDelays.push(delay);
    return next;
  },
}));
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
/** What the ads go by. Whoever does hears of a change, as from the real hooks. */
const mockAds = {
  nudge: null as unknown,
  isLive: false,
  visitNo: 1,
  plus: {} as Record<string, unknown>,
  listeners: new Set<() => void>(),
  useAds<TPart>(getPart: () => TPart): TPart {
    const {useSyncExternalStore} = jest.requireActual<typeof React>('react');
    return useSyncExternalStore(listener => {
      mockAds.listeners.add(listener);
      return () => mockAds.listeners.delete(listener);
    }, getPart);
  },
};
jest.mock('@hooks/useNudge', () => ({
  __esModule: true,
  default: () => mockAds.useAds(() => mockAds.nudge),
}));
jest.mock('@hooks/usePlus', () => ({
  __esModule: true,
  default: () => mockAds.useAds(() => mockAds.plus),
}));
jest.mock('@hooks/useIsPlusPlanOn', () => ({
  __esModule: true,
  default: () => mockAds.useAds(() => mockAds.plus.isPlanOn),
}));
jest.mock('@hooks/useHomeLook', () => ({
  __esModule: true,
  default: (
    _isNeeded: boolean,
    select: (look: {isSessionLive: boolean; visitNo: number}) => unknown,
  ) =>
    mockAds.useAds(() =>
      select({isSessionLive: mockAds.isLive, visitNo: mockAds.visitNo}),
    ),
}));
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), connectWithoutView: jest.fn()},
}));
jest.mock('@components/PlusAds/openAdTarget', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/PlusAds/PlusFeedCard', () => {
  const {Text: ActualText} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      id,
      onOpen,
      onClose,
    }: {
      id: string;
      onOpen: () => void;
      onClose: () => void;
    }) => (
      <>
        <ActualText testID={`card-ad-${id}`} onPress={onOpen} />
        <ActualText testID={`close-ad-${id}`} onPress={onClose} />
      </>
    ),
  };
});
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
/** The last row on the screen, as the list tells it. */
let mockLastVisibleRow = -1;
/** How far apart the list here puts its rows, whatever is in them. */
const MOCK_ROW_HEIGHT = 100;
// The list's contract without its windowing: header, rows, footer. Each row is
// in a cell of the feed's own, which the list tells where to be.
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
      CellRendererComponent: Cell,
      drawDistance,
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
      CellRendererComponent: React.ComponentType<{
        index: number;
        style: ViewStyle;
        children: React.ReactNode;
      }>;
      drawDistance: number;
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
        props: {data},
        scrollToOffset: mockScrollToOffset,
        computeVisibleIndices: () => ({
          startIndex: 0,
          endIndex: mockLastVisibleRow,
        }),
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
          maintainVisibleContentPosition={maintainVisibleContentPosition}
          drawDistance={drawDistance}>
          {ListHeaderComponent}
          {data?.map((item, index) => (
            <ScrollView key={keyExtractor(item)}>
              <Cell
                index={index}
                style={{position: 'absolute', top: index * MOCK_ROW_HEIGHT}}>
                {renderItem({item})}
              </Cell>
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
/** The cards that have mounted, in that order. */
const mockCardMounts: string[] = [];
jest.mock('@components/SessionFeed/SessionFeedCard', () => {
  const ReactActual = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
  }>('react');
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  function MockCard({item}: {item: {sessionId: string}}) {
    ReactActual.useEffect(() => {
      mockCardMounts.push(item.sessionId);
    }, [item.sessionId]);
    return <View testID={`card-${item.sessionId}`} />;
  }
  return {__esModule: true, default: MockCard};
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
const onShown = jest.fn();
const onDismiss = jest.fn();
const onOpen = jest.fn();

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

const PLAN = resolvePlan(undefined, false, undefined);

const FREE = {isPlanOn: true, hasPlus: false, plan: PLAN};

/**
 * The ads there are for the feed now, whether somebody is logging, and what
 * they have.
 */
function setAds(ids: PlusAdId[] | null, isLive = false, plus = FREE) {
  act(() => {
    mockAds.nudge = ids && {
      ad: {id: ids[0]},
      ads: ids.map(id => ({id})),
      onShown,
      onDismiss,
      onOpen,
    };
    mockAds.isLive = isLive;
    mockAds.plus = plus;
    mockAds.listeners.forEach(listener => listener());
  });
}

const feed = (
  isReady = true,
  areSuggestionsAllowed = true,
  isHeaderLoading = false,
) => (
  <SessionFeed
    userID="me"
    header={<HomeHeader testID="calendar" />}
    isReady={isReady}
    isHeaderLoading={isHeaderLoading}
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
  mockLastVisibleRow = -1;
  setFeed();
  setSuggestions(0);
  setAds(null);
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

// The fade itself is in `SkeletonHandover.test`. Here it's over at once.
describe('the cards that stand in for the first ones', () => {
  const firstPage = {entries: [], hasMore: true, isLoadingMore: true};
  const isShown = () => !!screen.queryByTestId('session-feed-skeleton');

  it('wait below the header, through its loading and the first page', () => {
    setFeed({entries: []});
    render(feed(false, true, true));
    expect(isShown()).toBe(true);
    expect(screen.getByTestId('session-feed-gap')).toBeTruthy();

    setFeed(firstPage);
    screen.rerender(feed());
    expect(isShown()).toBe(true);

    setFeed();
    screen.rerender(feed());
    expect(isShown()).toBe(false);
    expect(screen.getByTestId('card-s1')).toBeTruthy();
  });

  it('go with those of the header when there are stored cards', () => {
    setFeed();
    render(feed(false, true, true));
    expect(isShown()).toBe(true);
    screen.rerender(feed());
    expect(isShown()).toBe(false);
    expect(screen.getByTestId('card-s1')).toBeTruthy();
  });

  it('leave nothing behind when there are no cards to come', () => {
    setFeed(firstPage);
    render(feed());
    expect(isShown()).toBe(true);
    setFeed({entries: []});
    screen.rerender(feed());
    expect(isShown()).toBe(false);
    expect(screen.queryByTestId('session-feed-gap')).toBeNull();
  });

  it('stay away when the header has nothing to show either', () => {
    setFeed({entries: []});
    render(feed(false));
    expect(isShown()).toBe(false);
  });

  it('do not come back once the feed has shown', () => {
    render(feed());
    expect(isShown()).toBe(false);
    setFeed(firstPage);
    screen.rerender(feed());
    expect(isShown()).toBe(false);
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
    // The ads go by what's in view too, while there's a plan.
    setAds(null, false, {...FREE, isPlanOn: false});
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

describe('a session that lands while the feed is in view', () => {
  const hidden = {includeHiddenElements: true};
  const getHighlights = () =>
    screen.queryAllByTestId('session-feed-arrival-highlight', hidden);
  /** The list's cell around a card. */
  const getCell = (testID: string) => {
    let element = screen.getByTestId(testID).parent;
    while (
      element &&
      (typeof element.type !== 'string' ||
        StyleSheet.flatten(element.props.style as StyleProp<ViewStyle>)?.top ===
          undefined)
    ) {
      element = element.parent;
    }
    if (!element) {
      throw new Error(`${testID} is in no cell`);
    }
    return element;
  };
  /** Where that cell is laid out. */
  const getTop = (testID: string) =>
    StyleSheet.flatten(getCell(testID).props.style as StyleProp<ViewStyle>)
      ?.top;
  const land = (...sessionIds: string[]) => {
    setFeed({entries: sessionIds.map(makeItem)});
    screen.rerender(feed());
  };
  /** How far past the screen the list is told to keep rows. */
  const getDrawDistance = () =>
    screen.getByTestId('list').props.drawDistance as number;
  /** How many cards wait before they fade in. */
  const countWaits = () =>
    mockDelays.filter(delay => delay === ARRIVAL_FADE_DELAY).length;
  /** Home with two cards, the first of them on the screen. */
  const show = (feedY = 100) => {
    setFeed({entries: [makeItem('s1'), makeItem('s2')]});
    render(feed());
    layOut(SCREEN_HEIGHT, feedY);
  };

  beforeEach(() => {
    mockIsReducedMotion = false;
    mockDelays.length = 0;
  });

  it('is highlighted, and the cards below it stay to be glided down', () => {
    show();
    expect(getTop('card-s1')).toBe(0);
    expect(getTop('card-s2')).toBe(MOCK_ROW_HEIGHT);

    land('s0', 's1', 's2');
    expect(getHighlights()).toHaveLength(1);
    // It waits for the card that glides out of its place.
    expect(countWaits()).toBe(1);
    expect(
      within(getCell('card-s0')).getByTestId(
        'session-feed-arrival-highlight',
        hidden,
      ),
    ).toBeTruthy();
    expect(getTop('card-s0')).toBe(0);
    // The list has them a row lower. The glide takes them there.
    expect(getTop('card-s1')).toBe(0);
    expect(getTop('card-s2')).toBe(MOCK_ROW_HEIGHT);
  });

  // The list drops a row that is pushed past what it keeps mounted, and the
  // card would be gone before it could glide out.
  it('has the list keep more rows mounted while it lands, and no longer', () => {
    jest.useFakeTimers();
    try {
      show();
      expect(getDrawDistance()).toBe(DRAW_DISTANCE);

      land('s0', 's1', 's2');
      expect(getDrawDistance()).toBe(ARRIVAL_DRAW_DISTANCE);
      expect(0.6 * ARRIVAL_DRAW_DISTANCE).toBeGreaterThanOrEqual(600);

      act(() => jest.advanceTimersByTime(ARRIVAL_LIFETIME));
      expect(getDrawDistance()).toBe(DRAW_DISTANCE);
    } finally {
      jest.useRealTimers();
    }
  });

  it('moves only the cards below it', () => {
    setFeed({entries: [makeItem('s1'), makeItem('s3')]});
    render(feed());
    layOut(SCREEN_HEIGHT, 100);

    land('s1', 's2', 's3');
    expect(getHighlights()).toHaveLength(1);
    expect(getTop('card-s1')).toBe(0);
    expect(getTop('card-s2')).toBe(MOCK_ROW_HEIGHT);
    expect(getTop('card-s3')).toBe(MOCK_ROW_HEIGHT);
  });

  // The suggestions keep their place after the second card, so the card that
  // was second goes to after them. Gliding there would take it across them.
  it('has the card it sends past the friend suggestions fade in there', () => {
    setSuggestions(3);
    setFeed({entries: [makeItem('s1'), makeItem('s2'), makeItem('s3')]});
    render(feed());
    layOut(SCREEN_HEIGHT, 100);
    expect(getTop('card-suggestions')).toBe(2 * MOCK_ROW_HEIGHT);
    mockCardMounts.length = 0;

    land('s0', 's1', 's2', 's3');
    expect(getHighlights()).toHaveLength(1);
    expect(getTop('card-suggestions')).toBe(2 * MOCK_ROW_HEIGHT);
    // It is in its new place at once, and mounts again for its fade.
    expect(getTop('card-s2')).toBe(3 * MOCK_ROW_HEIGHT);
    expect([...mockCardMounts].sort()).toEqual(['s0', 's2']);
    // The others are still where they were, to be glided a row down.
    expect(getTop('card-s1')).toBe(0);
    expect(getTop('card-s3')).toBe(3 * MOCK_ROW_HEIGHT);
    // Both wait: a card glides out of the place of each.
    expect(countWaits()).toBe(2);
  });

  // With two new cards both cards above the suggestions go past them. Nothing
  // glides up there, so new cards that waited would leave the place empty.
  it('fades in at once where the cards before it went past the suggestions', () => {
    setSuggestions(3);
    setFeed({entries: [makeItem('s1'), makeItem('s2'), makeItem('s3')]});
    render(feed());
    layOut(SCREEN_HEIGHT, 100);
    mockCardMounts.length = 0;

    land('a', 'b', 's1', 's2', 's3');
    expect(getHighlights()).toHaveLength(2);
    expect(getTop('card-suggestions')).toBe(2 * MOCK_ROW_HEIGHT);
    expect([...mockCardMounts].sort()).toEqual(['a', 'b', 's1', 's2']);
    // Of the four that fade in, only the two below the suggestions wait.
    expect(countWaits()).toBe(2);
  });

  it('only fades in with Reduce Motion on: the others are moved at once', () => {
    mockIsReducedMotion = true;
    show();
    land('s0', 's1', 's2');
    expect(getHighlights()).toHaveLength(1);
    expect(getTop('card-s1')).toBe(MOCK_ROW_HEIGHT);
    expect(getTop('card-s2')).toBe(2 * MOCK_ROW_HEIGHT);
  });

  it('is a card like any other once the highlight is gone', () => {
    jest.useFakeTimers();
    try {
      show();
      land('s0', 's1', 's2');
      act(() => jest.advanceTimersByTime(ARRIVAL_LIFETIME));
      expect(getHighlights()).toHaveLength(0);
      expect(screen.getByTestId('card-s0')).toBeTruthy();
      // What the glide carried stays with the cell.
      expect(getTop('card-s1')).toBe(0);

      // The next page moves nobody, and nobody glides for it.
      land('s0', 's1', 's2', 's3');
      expect(getHighlights()).toHaveLength(0);
      expect(getTop('card-s3')).toBe(3 * MOCK_ROW_HEIGHT);
    } finally {
      jest.useRealTimers();
    }
  });

  // Where the list has the card that was first: that many rows down.
  it.each<[string, () => void, number]>([
    ['with more new cards than two', () => land('a', 'b', 'c', 's1', 's2'), 3],
    ['for a later page', () => land('s1', 's2', 's3'), 0],
    [
      'once the user has scrolled past where the feed starts',
      () => {
        scrollTo(200);
        land('s0', 's1', 's2');
      },
      1,
    ],
  ])('is put in its place with no more ado, %s', (_name, change, row) => {
    show();
    change();
    expect(getHighlights()).toHaveLength(0);
    expect(getTop('card-s1')).toBe(row * MOCK_ROW_HEIGHT);
  });

  it('is put in its place with no more ado, while the feed starts below the screen', () => {
    show(SCREEN_HEIGHT + 100);
    land('s0', 's1', 's2');
    expect(getHighlights()).toHaveLength(0);
    expect(getTop('card-s1')).toBe(MOCK_ROW_HEIGHT);
  });

  it('glides again once the user is back at the start of the feed', () => {
    show();
    scrollTo(200);
    scrollTo(50);
    land('s0', 's1', 's2');
    expect(getHighlights()).toHaveLength(1);
    expect(getTop('card-s1')).toBe(0);
  });

  it('has nothing to do with the first cards', () => {
    setFeed({entries: [], isLoadingMore: true, hasMore: true});
    render(feed());
    layOut(SCREEN_HEIGHT, 100);
    land('s1', 's2');
    expect(getHighlights()).toHaveLength(0);
    expect(getTop('card-s2')).toBe(MOCK_ROW_HEIGHT);
  });

  it('has nothing to do with cards that come while the header loads', () => {
    setFeed({entries: [makeItem('s1'), makeItem('s2')]});
    render(feed(true, true, true));
    layOut(SCREEN_HEIGHT, 100);
    setFeed({entries: [makeItem('s0'), makeItem('s1'), makeItem('s2')]});
    screen.rerender(feed(true, true, true));
    expect(getHighlights()).toHaveLength(0);
    expect(getTop('card-s1')).toBe(MOCK_ROW_HEIGHT);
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

describe('our own ads', () => {
  const items = Array.from({length: 20}, (_item, index) => ({
    ...makeItem(`s${index + 1}`),
    session: {start_time: 1000 - index},
  }));
  const [firstPlace, secondPlace] = feedAdPositions(items.length, PLAN);

  /** The sessions and the ads as they stand in the list. */
  const readRows = () =>
    screen
      .queryAllByTestId(/^card-/)
      .map(card => String(card.props.testID).replace('card-', ''));
  const withAds = (firstAd: string, secondAd: string) => {
    const rows = items.map(({sessionId}) => sessionId);
    rows.splice(secondPlace, 0, secondAd);
    rows.splice(firstPlace, 0, firstAd);
    return rows;
  };
  const renderFeed = () => {
    const view = render(feed());
    layOut(700, 520);
    return view;
  };
  /** Say what's on screen now, up to the row with this number. */
  const look = (lastRow: number) => {
    mockLastVisibleRow = lastRow;
    const data = readRows().map(name => {
      if (name === 'suggestions') {
        return {item: SUGGESTIONS_ROW};
      }
      return name.startsWith('ad-')
        ? {item: {adSlot: {index: 0, id: name.replace('ad-', '')}}}
        : {item: makeItem(name)};
    });
    fireEvent(screen.getByTestId('list'), 'viewableItemsChanged', {
      viewableItems: data.slice(0, lastRow + 1),
    });
  };

  beforeEach(() => setFeed({entries: items, friendItems: items}));

  it('are not there when none is due', () => {
    renderFeed();
    expect(readRows()).toEqual(items.map(({sessionId}) => sessionId));
  });

  it('stand between the sessions, and the feed does not count them', () => {
    setAds(['ad_free', 'palette']);
    renderFeed();
    expect(readRows()).toEqual(withAds('ad-ad_free', 'ad-palette'));

    look(firstPlace);
    expect(markSeen).toHaveBeenLastCalledWith(
      items.slice(0, firstPlace).map(({sessionId}) => makeItem(sessionId)),
    );
    expect(onShown).toHaveBeenCalledWith('ad_free');
    expect(onShown).not.toHaveBeenCalledWith('palette');
  });

  const startVisit = () => {
    HomeLook.leaveHome();
    HomeLook.enterHome();
    act(() => {
      mockAds.visitNo += 1;
      mockAds.listeners.forEach(listener => listener());
    });
  };

  describe('count as seen', () => {
    beforeEach(() => {
      HomeLook.enterHome();
      setAds(['ad_free', 'palette']);
    });

    it('when they come into view, and with each visit that finds them there', () => {
      renderFeed();
      look(firstPlace);
      look(firstPlace + 1);
      expect(onShown).toHaveBeenCalledTimes(1);
      startVisit();
      expect(onShown).toHaveBeenCalledTimes(2);
    });

    it('not behind another screen', () => {
      renderFeed();
      HomeLook.leaveHome();
      look(firstPlace);
      expect(onShown).not.toHaveBeenCalled();
      startVisit();
      expect(onShown).toHaveBeenCalledTimes(1);
    });

    it('not once they were closed', () => {
      renderFeed();
      look(firstPlace);
      fireEvent.press(screen.getByTestId('close-ad-ad_free'));
      onShown.mockClear();
      startVisit();
      expect(onShown).not.toHaveBeenCalled();
    });

    it('not once the sessions were gone, and they with them', () => {
      const view = renderFeed();
      look(firstPlace);
      view.rerender(feed(false));
      view.rerender(feed());
      expect(readRows()).toEqual(items.map(({sessionId}) => sessionId));
      onShown.mockClear();
      startVisit();
      expect(onShown).not.toHaveBeenCalled();
    });
  });

  // Home puts up its sessions anew as one starts, and a drink may change them.
  it('do not come back while nobody looks at Home', () => {
    HomeLook.enterHome();
    setAds(['ad_free', 'palette']);
    const view = renderFeed();
    HomeLook.leaveHome();
    view.rerender(feed(false));
    setFeed({entries: items.slice(1), friendItems: items});
    view.rerender(feed());
    expect(readRows()).toEqual(items.slice(1).map(({sessionId}) => sessionId));

    startVisit();
    expect(readRows()).toContain('ad-ad_free');
  });

  it('come in only below what somebody sees', () => {
    const view = renderFeed();
    mockLastVisibleRow = firstPlace + 1;
    setAds(['ad_free', 'palette']);
    view.rerender(feed());
    expect(readRows()).not.toContain('ad-ad_free');
    expect(readRows().indexOf('ad-palette')).toBeGreaterThan(
      mockLastVisibleRow,
    );
  });

  // docs/friend-suggestions.md, 4: a row of its own that isn't a session either.
  describe('with the friend suggestions among the same sessions', () => {
    const {AFTER_SESSION} = CONST.FRIEND_SUGGESTIONS;
    const withBoth = (firstAd: string, secondAd: string) => {
      const rows = withAds(firstAd, secondAd);
      rows.splice(AFTER_SESSION, 0, 'suggestions');
      return rows;
    };

    it('each come after as many sessions as without the other', () => {
      setSuggestions(3);
      setAds(['ad_free', 'palette']);
      renderFeed();
      expect(readRows()).toEqual(withBoth('ad-ad_free', 'ad-palette'));

      look(firstPlace + 1);
      expect(markSeen).toHaveBeenLastCalledWith(
        items.slice(0, firstPlace).map(({sessionId}) => makeItem(sessionId)),
      );
      expect(onShown).toHaveBeenCalledWith('ad_free');
    });

    it('an ad comes in right below the screen, and not on it', () => {
      setSuggestions(3);
      const view = renderFeed();
      // The last session above the ad's place is one row down for the people.
      mockLastVisibleRow = firstPlace + 1;
      setAds(['ad_free', 'palette']);
      view.rerender(feed());
      expect(readRows()).not.toContain('ad-ad_free');

      setAds(null);
      view.rerender(feed());
      mockLastVisibleRow = firstPlace;
      setAds(['ad_free', 'palette']);
      view.rerender(feed());
      expect(readRows()).toEqual(withBoth('ad-ad_free', 'ad-palette'));
    });

    it('an ad that the plan wants next to the people goes a session lower', () => {
      const {nudges} = FREE.plan;
      const plan = {
        ...FREE.plan,
        nudges: {
          ...nudges,
          surfaces: {
            ...nudges.surfaces,
            FEED_CARD: {
              ...nudges.surfaces.FEED_CARD,
              first_after: AFTER_SESSION,
            },
          },
        },
      };
      setAds(['ad_free'], false, {...FREE, plan});
      const view = renderFeed();
      const ids = items.map(({sessionId}) => sessionId);
      const alone = [...ids.slice(0, 3), 'ad-ad_free', ids[3]];
      expect(readRows().slice(0, 5)).toEqual(alone);

      // They come a moment later, and the ad stays between the same sessions.
      setSuggestions(3);
      view.rerender(feed());
      expect(readRows().slice(0, 6)).toEqual([
        ...alone.slice(0, AFTER_SESSION),
        'suggestions',
        ...alone.slice(AFTER_SESSION),
      ]);
    });

    it('the people count no ad above them', () => {
      setSuggestions(3);
      setAds(['ad_free']);
      const view = renderFeed();
      const left = items.slice(firstPlace - 1);
      setFeed({entries: left, friendItems: left});
      view.rerender(feed());
      const [first, second, third] = left.map(({sessionId}) => sessionId);
      expect(readRows().slice(0, 5)).toEqual([
        first,
        'ad-ad_free',
        second,
        'suggestions',
        third,
      ]);
    });
  });

  it('go when they are closed, and only below the screen', () => {
    setAds(['ad_free', 'palette']);
    const view = renderFeed();
    look(secondPlace + 1);
    fireEvent.press(screen.getByTestId('close-ad-palette'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    setAds(null);
    view.rerender(feed());
    // The one above stays, or the sessions on the screen would jump.
    expect(readRows()).toContain('ad-ad_free');
    expect(readRows()).not.toContain('ad-palette');

    look(0);
    expect(readRows()).toEqual(items.map(({sessionId}) => sessionId));
  });

  // Back from the background, back to Home, offline: the ads are decided anew.
  describe('when a new visit begins while somebody is past one', () => {
    const scrollPastFirst = () => {
      setAds(['ad_free', 'palette']);
      const view = renderFeed();
      look(firstPlace + 3);
      return view;
    };

    it('stay above the screen with none due, until that moves nothing', () => {
      const view = scrollPastFirst();
      const before = readRows().slice(0, firstPlace + 4);
      setAds(null);
      view.rerender(feed());
      expect(readRows().slice(0, firstPlace + 4)).toEqual(before);
      expect(before).toContain('ad-ad_free');
      expect(readRows()).not.toContain('ad-palette');

      look(0);
      expect(readRows()).toEqual(items.map(({sessionId}) => sessionId));
    });

    it('stay above the screen when others are due now', () => {
      const view = scrollPastFirst();
      const before = readRows().slice(0, firstPlace + 4);
      setAds(null);
      view.rerender(feed());
      setAds(['spritz', 'coin']);
      view.rerender(feed());
      expect(readRows().slice(0, firstPlace + 4)).toEqual(before);
      expect(readRows()).toEqual(withAds('ad-ad_free', 'ad-coin'));
    });

    it('can still be closed, and that counts', () => {
      const view = scrollPastFirst();
      setAds(null);
      view.rerender(feed());
      fireEvent.press(screen.getByTestId('close-ad-ad_free'));
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(readRows()).toEqual(items.map(({sessionId}) => sessionId));
    });
  });

  it('open the plan from their button', () => {
    setAds(['ad_free']);
    renderFeed();
    fireEvent.press(screen.getAllByTestId('card-ad-ad_free')[0]);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(mockOf('@components/PlusAds/openAdTarget')).toHaveBeenCalledWith(
      'ad_free',
      'feed_card',
    );
  });

  it.each<[string, () => void]>([
    ['a session is live', () => setAds(null, true)],
    ['they have Plus', () => setAds(null, false, {...FREE, hasPlus: true})],
    [
      'the plan goes off',
      () => setAds(null, false, {...FREE, isPlanOn: false}),
    ],
  ])('are all gone at once when %s', (_name, change) => {
    setAds(['ad_free', 'palette']);
    const view = renderFeed();
    look(secondPlace + 1);
    fireEvent.press(screen.getByTestId('close-ad-palette'));
    change();
    view.rerender(feed());
    expect(readRows()).toEqual(items.map(({sessionId}) => sessionId));
  });
});
