/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Home around the feed (docs/session-feed.md, 8.2): the heading with its count,
 * the button that stands in for it on a short screen, when friends are read
 * again, and what the list says when it's empty or at its end. The cards are in
 * `SessionFeedCard.test`.
 */
import React from 'react';
import {View as HomeHeader} from 'react-native';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import SessionFeed from '@components/SessionFeed';
import type {SessionFeedState} from '@hooks/useSessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';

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
jest.mock('@components/SessionFeed/SessionFeedMenu', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionFeed/openFeedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/SessionFeed/NoFriendsCard', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <View testID="no-friends" />};
});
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

const makeItem = (sessionId: string): SessionFeedItem => ({
  ownerID: 'ann',
  sessionId,
  isOwn: false,
  session: {start_time: 1000},
});

function setFeed(feed: Partial<SessionFeedState> = {}, newCount = 0) {
  mockOf('@hooks/useSessionFeed').mockReturnValue({
    items: [makeItem('s1')],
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
  });
}

const feed = (isReady = true) => (
  <SessionFeed
    userID="me"
    header={<HomeHeader testID="calendar" />}
    isReady={isReady}
    contentContainerStyle={undefined}
    newButtonBottom={20}
  />
);

/** Give the list a height and put the feed's heading at `y`. */
function layOut(height: number, y: number) {
  fireEvent(screen.getByTestId('list'), 'layout', {
    nativeEvent: {layout: {height}},
  });
  fireEvent(screen.getByTestId('session-feed'), 'layout', {
    nativeEvent: {layout: {x: 0, y, width: 375, height: 56}},
  });
}

const scrollTo = (y: number) =>
  fireEvent(screen.getByTestId('list'), 'scroll', {
    nativeEvent: {contentOffset: {y}},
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
  setFeed();
});
afterEach(() => jest.restoreAllMocks());

describe('SessionFeed', () => {
  it('puts the heading and the cards below what Home had', () => {
    render(feed());
    expect(screen.getByTestId('calendar')).toBeTruthy();
    expect(screen.getByText('homeScreen.feed.title')).toBeTruthy();
    expect(screen.getByTestId('card-s1')).toBeTruthy();
    expect(screen.queryByTestId('session-feed-new')).toBeNull();
    expect(screen.queryByTestId('no-friends')).toBeNull();
  });

  it('keeps to the header until its data is in', () => {
    render(feed(false));
    expect(screen.getByTestId('calendar')).toBeTruthy();
    expect(screen.queryByTestId('session-feed')).toBeNull();
    expect(screen.queryByTestId('card-s1')).toBeNull();
  });

  it('counts the new ones beside the heading', () => {
    setFeed({}, 3);
    render(feed());
    expect(screen.getByTestId('session-feed-new')).toHaveTextContent(
      'homeScreen.feed.newItems:{"count":3,"isWholePage":false}',
    );
  });

  it('remembers the cards that were on screen', () => {
    render(feed());
    const item = makeItem('s1');
    fireEvent(screen.getByTestId('list'), 'viewableItemsChanged', {
      viewableItems: [{item}],
    });
    expect(markSeen).toHaveBeenCalledWith([item]);
  });

  it('asks for friends only once it is known that there are none', () => {
    setFeed({friendIDs: undefined});
    const {rerender} = render(feed());
    expect(screen.queryByTestId('no-friends')).toBeNull();

    setFeed({friendIDs: []});
    rerender(feed());
    expect(screen.getByTestId('no-friends')).toBeTruthy();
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
  it('shows when the heading is below the screen, and fades on a scroll', () => {
    setFeed({}, 3);
    render(feed());
    layOut(550, 520);
    expect(screen.getByTestId('new-button')).toHaveTextContent('shown');

    scrollTo(24);
    expect(screen.getByTestId('new-button')).toHaveTextContent('shown');
    scrollTo(25);
    expect(screen.getByTestId('new-button')).toHaveTextContent('faded');
  });

  it('scrolls to the heading', () => {
    setFeed({}, 3);
    render(feed());
    layOut(550, 520);
    fireEvent.press(screen.getByTestId('new-button'));
    expect(mockScrollToOffset).toHaveBeenCalledWith({
      offset: 520,
      animated: true,
    });
  });

  it('stays away when the heading fits, or nothing is new', () => {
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

  it('is one line when there are no sessions at all', () => {
    setFeed({items: [], friendItems: []});
    render(feed());
    expect(screen.getByTestId('session-feed-empty')).toBeTruthy();
    expect(screen.queryByText('homeScreen.feed.end')).toBeNull();
  });

  it('is that line too when nothing could be read', () => {
    setFeed({items: [], friendItems: [], hasMore: true});
    render(feed());
    expect(screen.getByTestId('session-feed-empty')).toBeTruthy();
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
