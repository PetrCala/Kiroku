/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Home around the feed (docs/session-feed.md, 8.2): the button that counts the
 * new ones on a short screen, when friends are read again, that an empty feed
 * shows nothing, and what the list says at its end. The cards are in
 * `SessionFeedCard.test`.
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
import type {SessionFeedState} from '@hooks/useSessionFeed';
import * as HomeLook from '@libs/Plus/homeLook';
import type {PlusAdId} from '@libs/Plus/plan';
import {feedAdPositions} from '@libs/Plus/nudges';
import resolvePlan from '@libs/Plus/resolvePlan';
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

const mockScrollToOffset = jest.fn();
/** The last row on the screen, as the list tells it. */
let mockLastVisibleRow = -1;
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
    markAllSeen,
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
  mockLastVisibleRow = -1;
  setFeed();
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
    setFeed({items: [], friendItems: [], ...state});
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
    setFeed({items: [], friendItems: []});
    render(feed());
    refresh.mockClear();
    await act(async () => {
      fireEvent(screen.getByTestId('list'), 'refresh');
    });
    expect(refresh).toHaveBeenCalledTimes(1);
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
    const data = readRows().map(name =>
      name.startsWith('ad-')
        ? {item: {adSlot: {index: 0, id: name.replace('ad-', '')}}}
        : {item: makeItem(name)},
    );
    fireEvent(screen.getByTestId('list'), 'viewableItemsChanged', {
      viewableItems: data.slice(0, lastRow + 1),
    });
  };

  beforeEach(() => setFeed({items, friendItems: items}));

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
    setFeed({items: items.slice(1), friendItems: items});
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
