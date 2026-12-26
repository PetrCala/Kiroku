/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Home around the feed (docs/session-feed.md, 8.2): the button that counts the
 * new ones on a short screen, when friends are read again, that an empty feed
 * shows nothing, which card an entry gets, and what the list says at its end.
 * The cards are in `SessionFeedCard.test` and `JoinedFeedCard.test`.
 */
import React from 'react';
import {View as HomeHeader} from 'react-native';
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

const feed = (isReady = true) => (
  <SessionFeed
    userID="me"
    header={<HomeHeader testID="calendar" />}
    isReady={isReady}
    contentContainerStyle={undefined}
    newButtonBottom={20}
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
  it('puts the cards below what Home had, with a gap', () => {
    render(feed());
    expect(screen.getByTestId('calendar')).toBeTruthy();
    expect(screen.getByTestId('session-feed-gap')).toBeTruthy();
    expect(screen.getByTestId('card-s1')).toBeTruthy();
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
