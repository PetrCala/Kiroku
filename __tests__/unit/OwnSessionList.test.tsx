/* eslint-disable @typescript-eslint/naming-convention, rulesdir/prefer-actions-set-data -- jest mock factory keys (__esModule) are dictated by Node module shape, and this test seeds Onyx directly to model what the device holds */

/**
 * The list of all of your own sessions (docs/session-feed.md, 9): the day it
 * opens at, older sessions that still have to load, the search, and what a card
 * offers by the state of its session. The cards are in `SessionFeedCard.test`,
 * what a search finds is in `SessionSearch.test`.
 */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import OwnSessionList from '@components/OwnSessionList';
import {getLastSession} from '@libs/DrinkingSessionUtils';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import {fetchSessionsPage} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  HeldSessionDelete,
  Preferences,
} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    preferredLocale: 'en',
  }),
}));
jest.mock('@hooks/useNow', () => ({__esModule: true, default: () => 1000}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  __esModule: true,
  default: jest.fn(() => false),
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => ({me: {profile: {display_name: 'Me'}}}),
}));
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => true,
}));
jest.mock('@userActions/SessionFeed', () => ({
  __esModule: true,
  fetchSessionsPage: jest.fn(),
}));
jest.mock('@userActions/App', () => ({
  __esModule: true,
  setLastViewedCalendarDate: jest.fn(),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  navigateToEditSessionScreen: jest.fn(() => Promise.resolve()),
}));
const mockOpen = jest.fn();
jest.mock('@libs/openOwnSession', () => ({
  __esModule: true,
  default: (...args: unknown[]) => {
    mockOpen(...args);
  },
}));
const mockOpenMenu = jest.fn();
jest.mock('@components/SessionMenu/useSessionMenu', () => ({
  __esModule: true,
  default: () => ({openMenu: mockOpenMenu, menu: null}),
}));
const mockGoBack = jest.fn();
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    goBack: () => {
      mockGoBack();
    },
  },
}));
jest.mock('@components/SwipeBackGestureDetector', () => {
  const {View} = jest.requireActual<{View: React.ElementType}>('react-native');
  return {
    __esModule: true,
    default: ({
      onSwipeBack,
      children,
    }: {
      onSwipeBack: () => void;
      children: React.ReactNode;
    }) => (
      <View testID="swipe-back" onSwipeBack={onSwipeBack}>
        {children}
      </View>
    ),
  };
});
jest.mock('@components/SessionFeed/SessionFeedFooter', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({hasMore, endText}: {hasMore: boolean; endText: string}) => (
      <Text testID="footer">{hasMore ? 'more' : endText}</Text>
    ),
  };
});
jest.mock('@components/Social/SearchWindow', () => {
  const {TextInput} = jest.requireActual<{
    TextInput: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({onSearch}: {onSearch: (text: string) => void}) => (
      <TextInput
        testID="search"
        accessibilityLabel="search"
        accessibilityHint=""
        onChangeText={onSearch}
      />
    ),
  };
});
jest.mock('@components/SessionFeed/SessionFeedCard', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  type Handler = ((item: unknown) => void) | undefined;
  return {
    __esModule: true,
    default: ({
      item,
      onOpen,
      onOpenMenu,
      onLongPress,
      isDated,
    }: {
      item: {sessionId: string; session: {name?: string; ongoing?: boolean}};
      onOpen: (item: unknown) => void;
      onOpenMenu: Handler;
      onLongPress: Handler;
      isDated: boolean;
    }) => (
      <>
        <Text
          testID={`card-${item.sessionId}`}
          onPress={() => onOpen(item)}
          onLongPress={onLongPress ? () => onLongPress(item) : undefined}
          isDated={isDated}>
          {`${item.session.name}${item.session.ongoing ? ' (live)' : ''}`}
        </Text>
        {!!onOpenMenu && (
          <Text
            testID={`menu-${item.sessionId}`}
            onPress={() => onOpenMenu(item)}
          />
        )}
      </>
    ),
  };
});

const mockScrollToIndex = jest.fn(() => Promise.resolve());
const mockScrollToOffset = jest.fn();
let mockFirstVisible = 0;
let mockInitialIndex: number | undefined;
// The list's contract without its windowing: all rows, and `onLoad` once there
// are any.
jest.mock('@shopify/flash-list', () => {
  const {useEffect, useImperativeHandle, useRef} =
    jest.requireActual<typeof React>('react');
  const {ScrollView, View} =
    jest.requireActual<
      Record<
        'ScrollView' | 'View',
        React.ComponentType<Record<string, unknown> & {children?: unknown}>
      >
    >('react-native');
  type ListProps = {
    ref: React.Ref<unknown>;
    data: unknown[];
    renderItem: (info: {item: unknown}) => React.ReactNode;
    keyExtractor: (item: unknown) => string;
    onLoad?: () => void;
    ListEmptyComponent?: React.ReactNode;
    ListFooterComponent?: React.ReactNode;
    onScrollBeginDrag?: () => void;
    onViewableItemsChanged?: (info: unknown) => void;
    initialScrollIndex?: number;
    testID: string;
  };
  return {
    __esModule: true,
    FlashList: ({
      ref,
      data,
      renderItem,
      keyExtractor,
      onLoad,
      ListEmptyComponent,
      ListFooterComponent,
      onScrollBeginDrag,
      onViewableItemsChanged,
      initialScrollIndex,
      testID,
    }: ListProps) => {
      mockInitialIndex = initialScrollIndex;
      useImperativeHandle(ref, () => ({
        scrollToIndex: mockScrollToIndex,
        scrollToOffset: mockScrollToOffset,
        getFirstVisibleIndex: () => mockFirstVisible,
      }));
      const hasLoaded = useRef(false);
      useEffect(() => {
        if (hasLoaded.current || data.length === 0) {
          return;
        }
        hasLoaded.current = true;
        onLoad?.();
      });
      return (
        <ScrollView
          testID={testID}
          onScrollBeginDrag={onScrollBeginDrag}
          onViewableItemsChanged={onViewableItemsChanged}>
          {data.length === 0 && ListEmptyComponent}
          {data.map(item => (
            <View key={keyExtractor(item)}>{renderItem({item})}</View>
          ))}
          {ListFooterComponent}
        </ScrollView>
      );
    },
  };
});

const fetchPage = jest.mocked(fetchSessionsPage);
const onReady = jest.fn();
const onDayChange = jest.fn();

const makeSession = (
  start: string,
  session: Partial<DrinkingSession> = {},
): DrinkingSession => ({
  type: CONST.SESSION.TYPES.LIVE,
  start_time: Date.parse(start),
  end_time: Date.parse(start) + 1000,
  timezone: 'Europe/Prague',
  ...session,
});

const SESSIONS: DrinkingSessionList = {
  dec20: makeSession('2026-12-20T18:00:00Z', {name: 'Christmas party'}),
  dec11late: makeSession('2026-12-11T20:00:00Z', {name: 'Bar'}),
  dec11: makeSession('2026-12-11T12:00:00Z', {name: 'Lunch'}),
  nov2: makeSession('2026-11-02T18:00:00Z', {name: 'Quiz'}),
};

async function hold(
  sessions: DrinkingSessionList = SESSIONS,
  {isWhole = true}: {isWhole?: boolean} = {},
): Promise<void> {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {me: sessions},
      ...(isWhole && {[ONYXKEYS.SESSIONS_LOADED_FROM]: {me: 0}}),
    });
  });
}

const settle = () => act(async () => Promise.resolve());

async function renderList(day = '2026-12-11') {
  const view = render(
    <OwnSessionList
      userID="me"
      preferences={{} as Preferences}
      day={day as DateString}
      onReady={onReady}
      onDayChange={onDayChange}
    />,
  );
  await settle();
  return view;
}

const HIDDEN = {includeHiddenElements: true};
const shown = () =>
  screen
    .queryAllByTestId(/^card-/, HIDDEN)
    .map(({props}) => (props.testID as string).slice('card-'.length));
const landedAt = () => mockScrollToIndex.mock.calls;
const search = async (text: string) => {
  fireEvent.changeText(screen.getByTestId('search'), text);
  await settle();
};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockFirstVisible = 0;
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useIsLeavingSession')
    .default.mockReturnValue(false);
  fetchPage.mockResolvedValue({nextCursor: null} as never);
  await act(async () => {
    await Onyx.clear();
  });
});

describe('OwnSessionList', () => {
  it('has them all, newest first, with their dates', async () => {
    await hold();
    await renderList();
    expect(shown()).toEqual(['dec20', 'dec11late', 'dec11', 'nov2']);
    expect(screen.getByTestId('card-nov2').props.isDated).toBe(true);
    expect(screen.getByTestId('footer')).toHaveTextContent('ownSessions.end');
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('has the days in order when they start later than midnight', async () => {
    const sessions = {
      // Entered for Saturday 12 December, so stamped with its midnight
      entry: makeSession('2026-12-11T23:00:00Z', {
        type: CONST.SESSION.TYPES.EDIT,
        name: 'Entry',
      }),
      // 01:30 that night, and the evening before it
      night: makeSession('2026-12-12T00:30:00Z', {name: 'Night'}),
      evening: makeSession('2026-12-11T18:00:00Z', {name: 'Evening'}),
      // Saturday, 07:00
      morning: makeSession('2026-12-12T06:00:00Z', {name: 'Morning'}),
    };
    const startAt = (hour: DayStartHour) =>
      act(async () => {
        await Onyx.multiSet({
          [ONYXKEYS.CONFIG]: {feature_flags: {DAY_BOUNDARY: true}},
          [ONYXKEYS.PREFERENCES]: {day_start_hour: hour},
        });
      });
    await hold(sessions);
    await startAt(0);
    await renderList();
    // By their starts alone, as before
    expect(shown()).toEqual(['morning', 'night', 'entry', 'evening']);

    await startAt(6);
    expect(shown()).toEqual(['morning', 'entry', 'night', 'evening']);
    // The last session on Home is the one on top here, whichever is held.
    const ids = ['morning', 'entry', 'night', 'evening'] as const;
    ids.forEach((id, index) => {
      const held = Object.fromEntries(
        ids.slice(index).map(key => [key, sessions[key]]),
      );
      expect(getLastSession(held, 6)?.sessionId).toBe(id);
    });
  });

  it('opens at the latest session of the day', async () => {
    await hold();
    await renderList('2026-12-11');
    expect(landedAt()).toEqual([
      [{index: 1, animated: false, viewPosition: 0}],
    ]);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('opens a day without any at the last session before it', async () => {
    await hold();
    await renderList('2026-12-10');
    expect(landedAt()).toEqual([
      [{index: 3, animated: false, viewPosition: 0}],
    ]);
  });

  it('opens a day before all of them at the first session', async () => {
    await hold();
    await renderList('2020-01-01');
    expect(landedAt()).toEqual([
      [{index: 3, animated: false, viewPosition: 0}],
    ]);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('says so when there are none', async () => {
    await hold({});
    await renderList();
    expect(
      screen.getByText('dayOverviewScreen.noDrinkingSessions', HIDDEN),
    ).toBeTruthy();
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('loads older ones until it has the day', async () => {
    const {nov2, ...recent} = SESSIONS;
    fetchPage.mockImplementation(async () => {
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {me: {nov2}});
      return {nextCursor: 1} as never;
    });
    await hold(recent, {isWhole: false});
    await renderList('2026-11-02');
    await settle();
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(landedAt()).toEqual([
      [{index: 3, animated: false, viewPosition: 0}],
    ]);
  });

  it('opens at the oldest it has when the rest cannot load', async () => {
    const {nov2, ...recent} = SESSIONS;
    fetchPage.mockRejectedValue(new Error('offline'));
    await hold(recent, {isWhole: false});
    await renderList('2026-11-02');
    await settle();
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(landedAt()).toEqual([
      [{index: 2, animated: false, viewPosition: 0}],
    ]);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(nov2).toBeTruthy();
  });

  it('stays put when the day loads after it opened elsewhere', async () => {
    const {nov2, ...recent} = SESSIONS;
    fetchPage.mockRejectedValue(new Error('offline'));
    await hold(recent, {isWhole: false});
    await renderList('2026-11-02');
    await settle();
    expect(landedAt()).toHaveLength(1);

    // The whole history arrives, as it does once the app is back online.
    await hold({...recent, nov2});
    expect(shown()).toContain('nov2');
    expect(landedAt()).toHaveLength(1);
    expect(mockInitialIndex).toBeUndefined();
  });

  it('goes back on a swipe, from the list and from what a search found', async () => {
    await hold();
    await renderList();
    for (const list of ['own-sessions', 'own-sessions-found']) {
      const swipeArea = screen.getByTestId('swipe-back', HIDDEN);
      expect(within(swipeArea).getByTestId(list, HIDDEN)).toBeTruthy();
      mockGoBack.mockClear();
      fireEvent(swipeArea, 'swipeBack');
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      // eslint-disable-next-line no-await-in-loop -- the second list comes with the search
      await search('bar');
    }
  });

  describe('the day at the top', () => {
    const view = (...ids: string[]) =>
      fireEvent(screen.getByTestId('own-sessions'), 'viewableItemsChanged', {
        viewableItems: ids.map(id => ({
          index: Object.keys(SESSIONS).indexOf(id),
          item: {sessionId: id, session: SESSIONS[id]},
        })),
      });

    /** Longer than the list waits for a scroll to rest. */
    const rest = () =>
      act(
        () =>
          new Promise<void>(resolve => {
            setTimeout(resolve, 400);
          }),
      );

    it('goes to the calendar once a scroll of the user rests', async () => {
      await hold();
      await renderList();
      view('dec11late');
      await rest();
      expect(onDayChange).not.toHaveBeenCalled();

      fireEvent(screen.getByTestId('own-sessions'), 'scrollBeginDrag');
      view('dec20', 'dec11late');
      view('nov2', 'dec11');
      await rest();
      expect(onDayChange.mock.calls).toEqual([['2026-12-11']]);
      expect(App.setLastViewedCalendarDate).toHaveBeenCalledWith(
        'me',
        '2026-12-11',
      );
    });
  });

  describe('undoing a delete', () => {
    const setHeld = (sessionId: string | null) =>
      act(async () => {
        await Onyx.set(
          ONYXKEYS.HELD_SESSION_DELETE,
          sessionId ? ({sessionId} as HeldSessionDelete) : null,
        );
      });

    async function deleteAndUndo(sessionId: string) {
      await hold();
      await renderList();
      mockScrollToIndex.mockClear();
      await setHeld(sessionId);
      expect(shown()).not.toContain(sessionId);
      await setHeld(null);
      expect(shown()).toContain(sessionId);
    }

    it('scrolls up to a card that comes back above the others', async () => {
      mockFirstVisible = 1;
      await deleteAndUndo('dec11late');
      expect(landedAt()).toEqual([
        [{index: 1, animated: true, viewPosition: 0}],
      ]);
    });

    it('leaves the list alone when the card is in sight', async () => {
      mockFirstVisible = 1;
      await deleteAndUndo('nov2');
      expect(landedAt()).toEqual([]);
    });
  });

  describe('the search', () => {
    it('shows what it finds, and the whole list again when cleared', async () => {
      await hold();
      await renderList();
      await search('quiz');
      expect(shown()).toEqual(['nov2']);

      await search('');
      expect(shown()).toHaveLength(4);
      // Back at the day, not at the top.
      expect(landedAt()).toHaveLength(2);
      expect(landedAt()[1]).toEqual(landedAt()[0]);
    });

    it('says when nothing matches', async () => {
      await hold();
      await renderList();
      await search(' karaoke ');
      expect(shown()).toEqual([]);
      expect(
        screen.getByText('ownSessions.noMatches:{"query":"karaoke"}'),
      ).toBeTruthy();
      expect(screen.queryByTestId('own-sessions-incomplete')).toBeNull();
    });

    it('reads the rest of the history first', async () => {
      const {nov2, ...recent} = SESSIONS;
      let answer = () => {};
      fetchPage.mockImplementation(
        () =>
          new Promise(resolve => {
            answer = () => {
              Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
                me: {nov2},
              }).then(() => resolve({nextCursor: 1} as never));
            };
          }),
      );
      await hold(recent, {isWhole: false});
      await renderList();
      await search('quiz');
      // It isn't known yet that nothing matches.
      expect(fetchPage).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('own-sessions-no-matches')).toBeNull();

      await act(async () => {
        answer();
        await Promise.resolve();
      });
      await settle();
      expect(shown()).toEqual(['nov2']);
    });

    it('says when older sessions could not be read', async () => {
      const {nov2, ...recent} = SESSIONS;
      fetchPage.mockRejectedValue(new Error('offline'));
      await hold(recent, {isWhole: false});
      await renderList();
      await search('bar');
      await settle();
      expect(nov2).toBeTruthy();
      expect(shown()).toEqual(['dec11late']);
      expect(screen.getByTestId('own-sessions-incomplete')).toBeTruthy();
      expect(fetchPage).toHaveBeenCalledTimes(1);

      // Another search tries again.
      fetchPage.mockImplementation(async () => {
        await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {me: {nov2}});
        return {nextCursor: null} as never;
      });
      await search('quiz');
      await settle();
      expect(shown()).toEqual(['nov2']);
      expect(screen.queryByTestId('own-sessions-incomplete')).toBeNull();
    });
  });

  describe('a card', () => {
    it('opens, edits on a long press, and has a menu', async () => {
      await hold();
      await renderList();
      fireEvent.press(screen.getByTestId('card-dec20'));
      expect(mockOpen).toHaveBeenCalledWith('dec20', SESSIONS.dec20, undefined);
      fireEvent(screen.getByTestId('card-dec20'), 'longPress');
      expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith(
        'dec20',
        SESSIONS.dec20,
      );
      fireEvent.press(screen.getByTestId('menu-dec20'));
      expect(mockOpenMenu).toHaveBeenCalledWith(
        expect.objectContaining({sessionId: 'dec20'}),
      );
    });

    const holdLive = (id: string, name: string) =>
      act(async () => {
        await Onyx.set(
          ONYXKEYS.ONGOING_SESSION_DATA,
          makeSession('2026-12-22T18:00:00Z', {id, name, ongoing: true}),
        );
      });

    it('only opens a running session, from the live copy', async () => {
      await hold({
        ...SESSIONS,
        live: makeSession('2026-12-22T18:00:00Z', {
          name: 'Stale',
          ongoing: true,
        }),
      });
      await holdLive('live', 'Fresh');
      await renderList();
      expect(shown()[0]).toBe('live');
      expect(shown()).toHaveLength(5);
      const card = screen.getByTestId('card-live');
      expect(card).toHaveTextContent('Fresh (live)');
      expect(card.props.onLongPress).toBeUndefined();
      expect(screen.queryByTestId('menu-live')).toBeNull();

      fireEvent.press(card);
      expect(mockOpen).toHaveBeenCalledWith(
        'live',
        expect.objectContaining({name: 'Fresh', ongoing: true}),
        'live',
      );
    });

    it('has a running session the server does not know yet', async () => {
      await hold();
      await holdLive('new', 'Just started');
      await renderList();
      expect(shown()).toEqual(['new', 'dec20', 'dec11late', 'dec11', 'nov2']);
    });

    it('shows a session you are leaving as over, and changes nothing in it', async () => {
      jest
        .requireMock<{default: jest.Mock}>('@hooks/useIsLeavingSession')
        .default.mockImplementation((id: unknown) => id === 'live');
      await hold();
      await holdLive('live', 'Shared');
      await renderList();
      const card = screen.getByTestId('card-live');
      expect(card).toHaveTextContent('Shared');
      expect(card).not.toHaveTextContent('live');
      expect(card.props.onLongPress).toBeUndefined();
      expect(screen.queryByTestId('menu-live')).toBeNull();
    });
  });
});
