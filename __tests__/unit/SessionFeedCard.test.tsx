/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- the test of the day start hour seeds Onyx directly, the way the server's updates do */

/**
 * A card of the Home feed in each of its states (docs/session-feed.md, 8.6),
 * and the menu behind its "...". How the number and the bar look is in
 * `SessionNumberBlock.test`.
 */
import React from 'react';
import {PixelRatio, StyleSheet} from 'react-native';
import type {ViewStyle} from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import SessionFeedCard from '@components/SessionFeed/SessionFeedCard';
import type {SessionFeedCardProps} from '@components/SessionFeed/SessionFeedCard';
import SessionFeedMenu from '@components/SessionFeed/SessionFeedMenu';
import openFeedSession from '@components/SessionFeed/openFeedSession';
import type {SessionPhotoViewerProps} from '@components/SessionPhotoViewer/types';
import Navigation from '@libs/Navigation/Navigation';
import {PALETTES} from '@libs/SessionColorPalettes';
import type {SessionFeedItem} from '@libs/SessionFeed';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import * as DS from '@userActions/DrinkingSession';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, Preferences, Profile} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';

// Not shown but used, so these have to be what the app has.
const mockDateFormats: Record<string, string> = {
  'sessionMenu.dayFormat': 'MMM d',
  'sessionMenu.dayWithYearFormat': 'MMM d, yyyy',
};

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800, windowWidth: 375}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      mockDateFormats[key] ??
      (params ? `${key}:${JSON.stringify(params)}` : key),
    preferredLocale: 'en',
  }),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => {
  const {ScrollView} = jest.requireActual<{
    ScrollView: React.ComponentType;
  }>('react-native');
  return {__esModule: true, default: ScrollView};
});
// Around what lets a swipe back through (`SwipeBack.test`).
const mockPager = jest.fn();
jest.mock('@components/SwipeBackThroughPager', () => ({
  __esModule: true,
  default: ({
    isAtStart,
    children,
  }: {
    isAtStart: boolean;
    children: React.ReactElement<{horizontal?: boolean}>;
  }) => {
    mockPager({isAtStart, isSideways: children.props.horizontal});
    return children;
  },
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    PressableWithFeedback: Pressable,
    PressableWithoutFeedback: Pressable,
  };
});
jest.mock('expo-image', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    Image: ({
      source,
      transition,
      onLoad,
      onError,
    }: {
      source: unknown;
      transition?: unknown;
      onLoad?: () => void;
      onError?: () => void;
    }) => (
      <View
        testID="photo"
        source={source}
        transition={transition}
        onLoad={onLoad}
        onError={onError}
      />
    ),
  };
});
jest.mock('react-native-linear-gradient', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({style, children}: {style: unknown; children?: unknown}) => (
      <View testID="gradient" style={style}>
        {children}
      </View>
    ),
  };
});
// The viewer has its own tests; here it's what a card opens it with.
const mockViewer = jest.fn<null, [SessionPhotoViewerProps]>(() => null);
jest.mock('@components/SessionPhotoViewer', () => ({
  __esModule: true,
  default: (props: SessionPhotoViewerProps) => mockViewer(props),
}));
jest.mock('@components/SessionPhotoGallery/useSessionPhotoUrls', () => ({
  __esModule: true,
  default: jest.fn(() => ({photos: {}, refresh: jest.fn()})),
}));
// Every row as a button that does what it does, without the sheet around it.
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/PopoverMenu', () => {
  const {Text, View} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      menuItems,
      header,
    }: {
      menuItems: Array<{
        text: string;
        description?: string;
        onSelected: () => void;
      }>;
      header: React.ReactNode;
    }) => (
      <View>
        {header}
        {menuItems.map(({text, description, onSelected}) => (
          <View key={text}>
            <Text testID="menu-row" onPress={onSelected}>
              {text}
            </Text>
            <Text>{description}</Text>
          </View>
        ))}
      </View>
    ),
  };
});
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  updateSessionVisibility: jest.fn(),
  navigateToEditSessionScreen: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/SessionDelete', () => ({
  __esModule: true,
  holdSessionDelete: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: createStyleUtils} = jest.requireActual<{
  default: (theme: ThemeColors, styles: ThemeStyles) => unknown;
}>('@styles/utils');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
);
const styles = createStyles(theme);

const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const NOW = Date.UTC(2026, 11, 15, 18, 0, 0);

const preferences = {
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {
    small_beer: 0.5,
    beer: 1,
    cocktail: 1.5,
    other: 1,
    strong_shot: 1,
    weak_shot: 0.5,
    wine: 1,
  },
} as unknown as Preferences;
const profile = {display_name: 'Marek', photo_url: ''} as Profile;

const drink = (key: string, count: number) => ({
  ts: NOW,
  key,
  count,
  source: 'phone',
  author_uid: 'ann',
  target_uid: 'ann',
  created_at: NOW,
});

function makeItem(
  session: Partial<DrinkingSession> = {},
  isOwn = false,
): SessionFeedItem {
  return {
    ownerID: 'ann',
    sessionId: 's1',
    isOwn,
    session: {
      schema_version: 2,
      name: 'Advent market',
      type: CONST.SESSION.TYPES.LIVE,
      start_time: NOW - 48 * HOUR,
      end_time: NOW - 45 * HOUR,
      timezone: 'Europe/Prague',
      entries: {e1: drink('wine', 3), e2: drink('strong_shot', 1)},
      ...session,
    } as unknown as DrinkingSession,
  };
}

const onOpen = jest.fn();
const onOpenProfile = jest.fn();
const onOpenMenu = jest.fn();

/** The card without a menu, as a list can have it. */
function cardWithoutMenu(
  item: SessionFeedItem,
  options: Pick<SessionFeedCardProps, 'onLongPress' | 'isDated'> = {},
) {
  return (
    <SessionFeedCard
      item={item}
      profile={profile}
      preferences={preferences}
      now={NOW}
      onOpen={onOpen}
      onLongPress={options.onLongPress}
      isDated={options.isDated}
    />
  );
}

function renderCard(
  item: SessionFeedItem,
  props: Partial<SessionFeedCardProps> = {},
) {
  return render(
    <SessionFeedCard
      item={item}
      profile={profile}
      preferences={preferences}
      now={NOW}
      onOpen={onOpen}
      onOpenMenu={onOpenMenu}
      // eslint-disable-next-line react/jsx-props-no-spreading -- what a test is about
      {...props}
    />,
  );
}

const card = () => screen.getByTestId('session-feed-card-s1');
const label = () => card().props.accessibilityLabel as string;

beforeEach(() => {
  jest.clearAllMocks();
  mockOf('@hooks/useTheme').mockReturnValue(theme);
  mockOf('@hooks/useThemeStyles').mockReturnValue(styles);
  mockOf('@hooks/useStyleUtils').mockReturnValue(
    createStyleUtils(theme, styles),
  );
  mockOf('@hooks/useCurrentUserPreferences').mockReturnValue(undefined);
});

describe('SessionFeedCard', () => {
  it("says whose session it is, its name, the day, and the owner's units", () => {
    renderCard(makeItem());
    expect(screen.getByTestId('session-feed-owner')).toHaveTextContent('Marek');
    expect(screen.getByText(/^Advent market · /)).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.queryByTestId('session-feed-live')).toBeNull();
    expect(screen.queryByTestId('session-feed-private')).toBeNull();
    expect(screen.queryByTestId('session-feed-photos-s1')).toBeNull();
    expect(screen.queryByTestId('session-feed-caption')).toBeNull();
  });

  it("says the owner's day, and counts to it from the reader's today", async () => {
    Onyx.init({keys: ONYXKEYS});
    await act(() =>
      Onyx.multiSet({
        [ONYXKEYS.CONFIG]: {feature_flags: {DAY_BOUNDARY: true}},
        [ONYXKEYS.PREFERENCES]: {day_start_hour: 6},
      }),
    );
    // 05:00 on a Tuesday two weeks ago in Prague, whenever this runs
    const start = Date.UTC(2026, 11, 15, 4);
    const item = makeItem({name: '', start_time: start, end_time: start + 1});
    const dayWith = (hour?: DayStartHour) => {
      const {unmount} = renderCard(item, {
        isDated: true,
        preferences: {
          ...preferences,
          ...(hour !== undefined && {day_start_hour: hour}),
        },
      });
      const text = label();
      unmount();
      return text;
    };
    // The reader's 6 changes nothing for an owner with another hour, or none.
    expect(dayWith(6)).toContain('Dec 14');
    expect(dayWith(4)).toContain('Dec 15');
    expect(dayWith()).toContain('Dec 15');
    await act(() => Onyx.clear());
  });

  it('is one button that says everything on it to a screen reader', () => {
    renderCard(makeItem({caption: 'Still the best.', blackout: true}));
    expect(label()).toContain('Marek, Advent market, ');
    expect(label()).toContain('4 sessionNumbers.units');
    expect(label()).toContain('3h');
    expect(label()).toContain('liveSessionScreen.blackout');
    expect(label()).toContain('Still the best.');

    fireEvent.press(card());
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpenMenu).not.toHaveBeenCalled();
  });

  it('opens the menu from "..." alone', () => {
    const item = makeItem();
    renderCard(item);
    fireEvent.press(screen.getByTestId('session-feed-menu-s1'));
    expect(onOpenMenu).toHaveBeenCalledWith(item);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it.each([['face'], ['name']])(
    "opens the owner's profile from their %s, and the session from the rest",
    part => {
      const item = makeItem();
      renderCard(item, {onOpenProfile});
      fireEvent.press(screen.getByTestId(`session-feed-${part}-button`));
      expect(onOpenProfile.mock.calls).toEqual([['ann']]);
      expect(onOpen).not.toHaveBeenCalled();

      fireEvent.press(screen.getByText(/^Advent market · /));
      expect(onOpen.mock.calls).toEqual([[item]]);
      expect(onOpenProfile).toHaveBeenCalledTimes(1);
    },
  );

  it('opens your own profile from your own card', () => {
    renderCard(makeItem({}, true), {onOpenProfile});
    fireEvent.press(screen.getByText('common.you'));
    expect(onOpenProfile.mock.calls).toEqual([['ann']]);
  });

  it('stays one button to a screen reader, and opens the profile from "..."', () => {
    renderCard(makeItem(), {onOpenProfile});
    expect(within(card()).getAllByRole('button')).toHaveLength(1);
    ['face', 'name'].forEach(part =>
      expect(
        screen.getByTestId(`session-feed-${part}-button`).props.accessible,
      ).toBe(false),
    );
  });

  it('opens the session from the face and the name too, in a list of one person', () => {
    renderCard(makeItem());
    expect(screen.queryByTestId('session-feed-face-button')).toBeNull();
    expect(screen.queryByTestId('session-feed-name-button')).toBeNull();
    fireEvent.press(screen.getByTestId('session-feed-owner'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('has no "..." without a menu, and edits on a long press if it may', () => {
    const item = makeItem({}, true);
    const onLongPress = jest.fn();
    const {rerender} = render(cardWithoutMenu(item));
    expect(screen.queryByTestId('session-feed-menu-s1')).toBeNull();
    fireEvent(card(), 'longPress');

    rerender(cardWithoutMenu(item, {onLongPress}));
    fireEvent(card(), 'longPress');
    expect(onLongPress.mock.calls).toEqual([[item]]);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('says the day itself in a list that goes back years', () => {
    // A day of this year has no year, so the year is held where the card's is.
    jest.useFakeTimers({now: new Date(NOW)});
    try {
      const {rerender} = render(cardWithoutMenu(makeItem(), {isDated: true}));
      expect(screen.getByText('Advent market · Dec 13')).toBeTruthy();
      expect(label()).toContain('Marek, Advent market, Dec 13');

      const older = makeItem({start_time: Date.UTC(2024, 11, 2, 18)});
      rerender(cardWithoutMenu(older, {isDated: true}));
      expect(screen.getByText('Advent market · Dec 2, 2024')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('badges a running session and counts its time so far', () => {
    renderCard(
      makeItem({ongoing: true, start_time: NOW - 70 * MINUTE, end_time: NOW}),
    );
    expect(screen.getByTestId('session-feed-live')).toBeTruthy();
    expect(screen.getByText(/^sessionNumbers\.soFar/)).toHaveTextContent(
      /1h 10m/,
    );
    expect(label()).toContain('homeScreen.feed.live');
  });

  it('drops the badge and the time of one that was never closed', () => {
    renderCard(makeItem({ongoing: true, start_time: NOW - 13 * HOUR}));
    expect(screen.queryByTestId('session-feed-live')).toBeNull();
    expect(screen.queryByText(/^sessionNumbers\.soFar/)).toBeNull();
  });

  it('calls your own "You", and says when only you see it', () => {
    renderCard(makeItem({visibility: 'private'}, true));
    expect(screen.getByTestId('session-feed-owner')).toHaveTextContent(
      'common.you',
    );
    expect(screen.getByTestId('session-feed-private')).toBeTruthy();
    expect(label()).toContain('homeScreen.feed.onlyYou');
  });

  it('has no time for a session entered afterwards', () => {
    renderCard(makeItem({type: CONST.SESSION.TYPES.EDIT}));
    expect(screen.queryByText('3h 0m')).toBeNull();
    expect(screen.getByText(/^sessionNumbers\.units/)).toBeTruthy();
  });

  it('shows a session without drinks as 0 units', () => {
    renderCard(makeItem({entries: undefined}));
    expect(screen.getByText('0')).toBeTruthy();
  });

  it('says "Yesterday" once midnight passes, on a card that stays open', () => {
    jest.useFakeTimers({now: new Date(2026, 11, 15, 23, 59, 30)});
    try {
      renderCard(makeItem({start_time: Date.UTC(2026, 11, 15, 11)}));
      expect(
        screen.getByText(
          'Advent market · homeScreen.banners.lastSession.today',
        ),
      ).toBeTruthy();
      act(() => {
        jest.advanceTimersByTime(MINUTE);
      });
      expect(
        screen.getByText(
          'Advent market · homeScreen.banners.lastSession.yesterday',
        ),
      ).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('draws half a session, with no start yet, next to a whole one', () => {
    const half = makeItem({start_time: undefined, name: 'Half'});
    render(
      <>
        {[{...half, sessionId: 's2'}, makeItem()].map(item => (
          <SessionFeedCard
            key={item.sessionId}
            item={item}
            profile={profile}
            preferences={preferences}
            now={NOW}
            onOpen={onOpen}
            onOpenMenu={onOpenMenu}
          />
        ))}
      </>,
    );
    expect(screen.getByText('Half ·')).toBeTruthy();
    expect(screen.getByText(/^Advent market · ./)).toBeTruthy();
  });

  /** A friend's card, where the owner draws in Sunset by other numbers. */
  function renderFriendCard() {
    render(
      <SessionFeedCard
        item={makeItem()}
        profile={profile}
        preferences={{
          ...preferences,
          units_to_colors: {yellow: 3, orange: 10},
          drinks_to_units: {...preferences.drinks_to_units, wine: 2},
          session_color_palette: PALETTES.sunset,
        }}
        now={NOW}
        onOpen={onOpen}
        onOpenMenu={onOpenMenu}
      />,
    );
  }

  const lastBlockColor = () => {
    const fills = screen.getAllByTestId(/^session-number-block-\d+-fill$/, {
      includeHiddenElements: true,
    });
    return StyleSheet.flatten((fills.at(-1)?.props as {style: ViewStyle}).style)
      .backgroundColor;
  };

  it("draws a friend's session in the owner's palette, by the owner's numbers", () => {
    // You drink by other numbers and draw in Ocean.
    mockOf('@hooks/useCurrentUserPreferences').mockReturnValue({
      ...preferences,
      units_to_colors: {yellow: 20, orange: 30},
      drinks_to_units: {...preferences.drinks_to_units, wine: 0.5},
      session_color_palette: PALETTES.ocean,
    });
    renderFriendCard();

    // 3 wines at 2 and a shot at 1 is 7, orange by the owner's thresholds.
    expect(screen.getByTestId('session-number-units')).toHaveTextContent('7');
    expect(lastBlockColor()).toBe(PALETTES.sunset.orange);
  });

  it('draws it in your palette when you use yours for everyone', () => {
    mockOf('@hooks/useCurrentUserPreferences').mockReturnValue({
      ...preferences,
      session_color_palette: PALETTES.ocean,
      use_own_palette_for_others: true,
    });
    renderFriendCard();

    expect(lastBlockColor()).toBe(PALETTES.ocean.orange);
  });
});

describe('the photos of a card', () => {
  const photo = (name: string, addedAt: number, w: number, h: number) => ({
    path: `p/${name}`,
    w,
    h,
    added_at: addedAt,
    added_by: 'ann',
    url: `https://photos.example.test/${name}`,
    expires_at: Date.now() + HOUR,
  });
  const photosOf = (
    ...list: Array<ReturnType<typeof photo> & {card?: unknown}>
  ) =>
    ({
      photos: Object.fromEntries(list.map(item => [item.path, item])),
    }) as unknown as Partial<DrinkingSession>;
  const box = () => screen.getByTestId('session-feed-photos-s1');
  const shape = () =>
    (StyleSheet.flatten(box().props.style as ViewStyle) ?? {}).aspectRatio;
  const layOut = (width: number) =>
    fireEvent(box(), 'layout', {nativeEvent: {layout: {width}}});
  const shownUrls = () =>
    screen
      .getAllByTestId('photo')
      .map(({props}) => (props.source as {uri: string}).uri);

  it('takes the shape of the oldest, between 4:5 and 4:3', () => {
    const {unmount} = renderCard(
      makeItem(
        photosOf(photo('new', 2, 100, 100), photo('old', 1, 1200, 1000)),
      ),
    );
    expect(shape()).toBeCloseTo(1.2);
    unmount();

    const tall = renderCard(makeItem(photosOf(photo('tall', 1, 900, 1600))));
    expect(shape()).toBeCloseTo(4 / 5);
    tall.unmount();

    renderCard(makeItem(photosOf(photo('wide', 1, 2000, 500))));
    expect(shape()).toBeCloseTo(4 / 3);
  });

  it('counts several, and loads one ahead of the swipe', () => {
    renderCard(
      makeItem(
        photosOf(
          photo('b', 2, 4, 3),
          photo('a', 1, 4, 3),
          photo('c', 3, 4, 3),
          photo('d', 4, 4, 3),
        ),
      ),
    );
    layOut(343);
    const count = () => screen.getByTestId('session-feed-photo-count-s1');
    expect(count()).toHaveTextContent('1/4');
    expect(shownUrls()).toEqual([
      'https://photos.example.test/a',
      'https://photos.example.test/b',
    ]);

    const [firstPhoto] = screen.getAllByTestId('photo');
    fireEvent.scroll(firstPhoto, {nativeEvent: {contentOffset: {x: 343}}});
    expect(count()).toHaveTextContent('2/4');
    expect(shownUrls()).toHaveLength(3);
  });

  it('lets a swipe back through at the first photo only', () => {
    renderCard(makeItem(photosOf(photo('b', 2, 4, 3), photo('a', 1, 4, 3))));
    layOut(343);
    expect(mockPager).toHaveBeenLastCalledWith({
      isAtStart: true,
      isSideways: true,
    });

    const [firstPhoto] = screen.getAllByTestId('photo');
    fireEvent.scroll(firstPhoto, {nativeEvent: {contentOffset: {x: 343}}});
    expect(mockPager).toHaveBeenLastCalledWith({
      isAtStart: false,
      isSideways: true,
    });
    fireEvent.scroll(firstPhoto, {nativeEvent: {contentOffset: {x: 0}}});
    expect(mockPager).toHaveBeenLastCalledWith({
      isAtStart: true,
      isSideways: true,
    });
  });

  it('has a dot for each photo over the number, and moves the current one with the swipe', () => {
    renderCard(
      makeItem(
        photosOf(photo('b', 2, 4, 3), photo('a', 1, 4, 3), photo('c', 3, 4, 3)),
      ),
    );
    layOut(343);
    // Hidden from screen readers: the count says the same.
    const hidden = {includeHiddenElements: true};
    const shade = within(screen.getByTestId('session-feed-photo-shade-s1'));
    const dots = () =>
      within(shade.getByTestId('session-feed-photo-dots-s1', hidden))
        .getAllByTestId(/^session-photo-dot/, hidden)
        .map(({props}) => props.testID as string);
    expect(dots()).toEqual([
      'session-photo-dot-current',
      'session-photo-dot',
      'session-photo-dot',
    ]);

    const [firstPhoto] = screen.getAllByTestId('photo');
    fireEvent.scroll(firstPhoto, {nativeEvent: {contentOffset: {x: 686}}});
    expect(dots()).toEqual([
      'session-photo-dot',
      'session-photo-dot',
      'session-photo-dot-current',
    ]);
  });

  it('opens the one tapped in the viewer, not the page', () => {
    renderCard(makeItem(photosOf(photo('b', 2, 4, 3), photo('a', 1, 4, 3))));
    layOut(343);
    expect(mockViewer).not.toHaveBeenCalled();

    fireEvent.press(screen.getAllByTestId('photo')[1]);
    expect(onOpen).not.toHaveBeenCalled();
    expect(mockViewer.mock.lastCall?.[0]).toEqual(
      expect.objectContaining({
        initialIndex: 1,
        sessionId: 's1',
        ownerID: 'ann',
        photos: [
          expect.objectContaining({
            id: 'p/a',
            url: 'https://photos.example.test/a',
          }),
          expect.objectContaining({
            id: 'p/b',
            url: 'https://photos.example.test/b',
          }),
        ],
      }),
    );
    // The card's own number, worked out with the owner's preferences.
    expect(mockViewer.mock.lastCall?.[0].numbers.units).toBe(4);

    act(() => mockViewer.mock.lastCall?.[0].onClose());
    const calls = mockViewer.mock.calls.length;
    fireEvent(box(), 'layout', {nativeEvent: {layout: {width: 344}}});
    expect(mockViewer).toHaveBeenCalledTimes(calls);
  });

  it('has no count and no dots for a single one', () => {
    renderCard(makeItem(photosOf(photo('a', 1, 4, 3))));
    expect(screen.queryByTestId('session-feed-photo-count-s1')).toBeNull();
    expect(
      screen.queryByTestId('session-feed-photo-dots-s1', {
        includeHiddenElements: true,
      }),
    ).toBeNull();
  });

  // On iOS a gradient's padding moves its children down twice, and the number
  // ended up below the photo. Jest lays nothing out, so this holds the gradient
  // to what's safe there: no padding, and the number beside it, not inside.
  it('lays the number over the gradient, not inside it', () => {
    renderCard(makeItem(photosOf(photo('a', 1, 4, 3))));
    const shade = within(screen.getByTestId('session-feed-photo-shade-s1'));
    const gradient = shade.getByTestId('gradient');

    expect(shade.getByTestId('session-number-units')).toBeTruthy();
    expect(within(gradient).queryByTestId('session-number-units')).toBeNull();
    expect(StyleSheet.flatten(gradient.props.style as ViewStyle)).toEqual(
      StyleSheet.flatten(StyleSheet.absoluteFill),
    );
  });

  it('asks for urls only when the ones it was sent are missing or too old', () => {
    const lastRequest = (): unknown =>
      mockOf('@components/SessionPhotoGallery/useSessionPhotoUrls').mock
        .lastCall;
    const {unmount} = renderCard(makeItem(photosOf(photo('a', 1, 4, 3))));
    expect(lastRequest()).toEqual([undefined, expect.anything(), 'ann']);
    unmount();

    const old = {...photo('z', 1, 4, 3), expires_at: Date.now() - MINUTE};
    renderCard(makeItem(photosOf(old)));
    expect(lastRequest()).toEqual(['s1', expect.anything(), 'ann']);
  });

  // docs/session-photo-card-size.md, 4.6. Which file suits which frame is in
  // `pickFeedPhotoFile.test`; here it's what the card does with the answer.
  describe('with card-size files', () => {
    const cardOf = (name: string, w: number, h: number) => ({
      path: `p/card/${name}.webp`,
      w,
      h,
      url: `https://photos.example.test/card/${name}`,
    });
    const own = (name: string) => `https://photos.example.test/${name}`;
    const sources = () =>
      screen
        .getAllByTestId('photo')
        .map(({props}) => props.source as {uri: string; cacheKey: string});
    const urlsHook = () =>
      mockOf('@components/SessionPhotoGallery/useSessionPhotoUrls');
    const portrait = (name: string, addedAt: number) => ({
      ...photo(name, addedAt, 1080, 1440),
      card: cardOf(name, 960, 1280),
    });
    const landscape = (name: string, addedAt: number) => ({
      ...photo(name, addedAt, 1080, 810),
      card: cardOf(name, 960, 720),
    });
    let pixelRatio: jest.SpyInstance<number, []>;

    beforeEach(() => {
      // A 393 pt phone at 3x, whose card is 361 wide.
      pixelRatio = jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
    });

    afterEach(() => {
      pixelRatio.mockRestore();
      urlsHook().mockImplementation(() => ({photos: {}, refresh: jest.fn()}));
    });

    it('loads a card file that covers the frame, and keeps it under its own path', () => {
      renderCard(makeItem(photosOf(portrait('a', 1))));
      layOut(361);

      expect(sources()).toEqual([
        {uri: cardOf('a', 0, 0).url, cacheKey: 'p/card/a.webp'},
      ]);
    });

    it("loads a landscape photo's own file behind a portrait one", () => {
      renderCard(makeItem(photosOf(portrait('a', 1), landscape('b', 2))));
      layOut(361);

      expect(sources()).toEqual([
        {uri: cardOf('a', 0, 0).url, cacheKey: 'p/card/a.webp'},
        {uri: own('b'), cacheKey: 'p/b'},
      ]);
    });

    it('loads a photo with no card file exactly as before', () => {
      renderCard(makeItem(photosOf(photo('a', 1, 1080, 1440))));
      layOut(361);

      expect(sources()).toEqual([{uri: own('a'), cacheKey: 'p/a'}]);
    });

    it('fades a photo in once, not each time its card scrolls back in', () => {
      const faded = makeItem(photosOf(photo('faded', 1, 1080, 1440)));
      const getTransition = () =>
        screen.getByTestId('photo').props.transition as unknown;
      const {unmount} = renderCard(faded);
      layOut(361);
      expect(getTransition()).toMatchObject({duration: 200});
      fireEvent(screen.getByTestId('photo'), 'load');
      expect(getTransition()).toMatchObject({duration: 200});
      unmount();

      renderCard(faded);
      layOut(361);
      expect(getTransition()).toBeNull();
    });

    it("goes back to the photo's own file when the card file won't load, and stays there", () => {
      renderCard(makeItem(photosOf(portrait('a', 1))));
      layOut(361);

      fireEvent(screen.getByTestId('photo'), 'error');
      expect(sources()).toEqual([{uri: own('a'), cacheKey: 'p/a'}]);

      // The photo's own file failing is what it always was: the card file
      // isn't tried again.
      fireEvent(screen.getByTestId('photo'), 'error');
      expect(sources()).toEqual([{uri: own('a'), cacheKey: 'p/a'}]);
    });

    it('gives the card file another try once there is a fresh url for it', () => {
      const first = portrait('a', 1);
      const {rerender} = renderCard(makeItem(photosOf(first)));
      layOut(361);
      fireEvent(screen.getByTestId('photo'), 'error');
      expect(sources()).toEqual([{uri: own('a'), cacheKey: 'p/a'}]);

      const fresh = `${first.card.url}?fresh`;
      rerender(
        <SessionFeedCard
          item={makeItem(
            photosOf({...first, card: {...first.card, url: fresh}}),
          )}
          profile={profile}
          preferences={preferences}
          now={NOW}
          onOpen={onOpen}
          onOpenMenu={onOpenMenu}
        />,
      );
      expect(sources()).toEqual([{uri: fresh, cacheKey: 'p/card/a.webp'}]);
    });

    it("opens the viewer on the photo's own file, over a card file that has loaded here", () => {
      renderCard(makeItem(photosOf(portrait('a', 1), landscape('b', 2))));
      layOut(361);
      const viewerPhotos = () => mockViewer.mock.lastCall?.[0].photos;

      // Tapped before anything has loaded: nothing to show in the meantime.
      fireEvent.press(screen.getAllByTestId('photo')[0]);
      expect(viewerPhotos()).toEqual([
        {id: 'p/a', path: 'p/a', w: 1080, h: 1440, url: own('a')},
        {id: 'p/b', path: 'p/b', w: 1080, h: 810, url: own('b')},
      ]);
      act(() => mockViewer.mock.lastCall?.[0].onClose());

      fireEvent(screen.getAllByTestId('photo')[0], 'load');
      fireEvent.press(screen.getAllByTestId('photo')[0]);
      expect(viewerPhotos()).toEqual([
        {
          id: 'p/a',
          path: 'p/a',
          w: 1080,
          h: 1440,
          url: own('a'),
          placeholder: {url: cardOf('a', 0, 0).url, path: 'p/card/a.webp'},
        },
        // Its own file is what the card loaded, so the viewer has it at once.
        {id: 'p/b', path: 'p/b', w: 1080, h: 810, url: own('b')},
      ]);
    });

    it('takes the card file of your own photo from the urls it asks for', () => {
      // The record on the device names the card file, with no url.
      const record = {
        path: 'p/mine',
        w: 1080,
        h: 1440,
        added_at: 1,
        added_by: 'ann',
        card: {path: 'p/card/mine.webp', w: 960, h: 1280},
      };
      urlsHook().mockImplementation(() => ({
        photos: {
          'p/mine': {
            ...record,
            url: own('mine'),
            expires_at: Date.now() + HOUR,
            card: cardOf('mine', 960, 1280),
          },
        },
        refresh: jest.fn(),
      }));
      renderCard(makeItem({photos: {'p/mine': record}}, true));
      layOut(361);

      expect(sources()).toEqual([
        {uri: cardOf('mine', 0, 0).url, cacheKey: 'p/card/mine.webp'},
      ]);
    });

    it("loads the photo's own file while the server names a card file without a url", () => {
      const record = {
        path: 'p/bare',
        w: 1080,
        h: 1440,
        added_at: 1,
        added_by: 'ann',
        card: {path: 'p/card/bare.webp', w: 960, h: 1280},
      };
      urlsHook().mockImplementation(() => ({
        photos: {
          'p/bare': {
            ...record,
            url: own('bare'),
            expires_at: Date.now() + HOUR,
          },
        },
        refresh: jest.fn(),
      }));
      renderCard(makeItem({photos: {'p/bare': record}}, true));
      layOut(361);

      expect(sources()).toEqual([{uri: own('bare'), cacheKey: 'p/bare'}]);
    });
  });
});

describe('SessionFeedMenu', () => {
  const renderMenu = (item: SessionFeedItem, isOnProfile = false) =>
    render(
      <SessionFeedMenu
        item={item}
        profile={profile}
        preferences={undefined}
        isVisible
        isOnProfile={isOnProfile}
        onClose={jest.fn()}
      />,
    );
  const rows = () =>
    screen.getAllByTestId('menu-row').map(row => row.props.children as string);
  const select = (text: string) =>
    act(() => {
      fireEvent.press(screen.getByText(text));
    });

  it('names the session it is about', () => {
    renderMenu(makeItem());
    expect(
      within(screen.getByTestId('session-feed-menu-header')).getByText(
        /^Marek · Advent market, /,
      ),
    ).toBeTruthy();
  });

  it('lets you edit, add photos to, hide and delete your own', () => {
    const item = makeItem({}, true);
    renderMenu(item);
    expect(rows()).toEqual([
      'sessionMenu.edit',
      'sessionMenu.addPhotos',
      'sessionMenu.makePrivate',
      'sessionMenu.delete',
    ]);
    expect(screen.getByTestId('session-feed-menu-header')).toBeTruthy();
    expect(screen.getByText('sessionMenu.makePrivateDescription')).toBeTruthy();

    select('sessionMenu.makePrivate');
    expect(DS.updateSessionVisibility).toHaveBeenCalledWith(
      's1',
      item.session,
      'private',
    );
    select('sessionMenu.edit');
    expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith(
      's1',
      item.session,
    );
    select('sessionMenu.addPhotos');
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s1'),
    );
    select('sessionMenu.delete');
    expect(SessionDelete.holdSessionDelete).toHaveBeenCalledWith(
      's1',
      item.session,
    );
  });

  it('offers to show a private one to friends again', () => {
    const item = makeItem({visibility: 'private'}, true);
    renderMenu(item);
    select('sessionMenu.showToFriends');
    expect(DS.updateSessionVisibility).toHaveBeenCalledWith(
      's1',
      item.session,
      'friends',
    );
  });

  it("opens a friend's profile, or reports the session", () => {
    renderMenu(makeItem());
    expect(rows()).toEqual([
      'homeScreen.feed.menu.openProfile:{"displayName":"Marek"}',
      'homeScreen.feed.menu.report',
    ]);
    select('homeScreen.feed.menu.openProfile:{"displayName":"Marek"}');
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.PROFILE.getRoute('ann'),
    );
    select('homeScreen.feed.menu.report');
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      'profile/ann/report?sessionId=s1',
    );
  });

  it("doesn't offer a friend's profile on that profile", () => {
    renderMenu(makeItem(), true);
    expect(rows()).toEqual(['homeScreen.feed.menu.report']);
  });

  it('is the same for your own session on your profile', () => {
    renderMenu(makeItem({}, true), true);
    expect(rows()).toEqual([
      'sessionMenu.edit',
      'sessionMenu.addPhotos',
      'sessionMenu.makePrivate',
      'sessionMenu.delete',
    ]);
  });
});

describe('openFeedSession', () => {
  it("opens your own session's page, and a friend's session as theirs", () => {
    openFeedSession(makeItem({}, true));
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s1'),
    );
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      'drinking-session/s1/summary',
    );

    openFeedSession(makeItem());
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      'drinking-session/s1/summary?ownerID=ann',
    );
  });
});
