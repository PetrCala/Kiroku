/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The joint card of the Home feed (docs/joined-sessions.md, 8.1): who is on it
 * and in what words, whose photo is on screen, a row per person, and where each
 * tap goes. How the numbers and the strip look is in `SessionNumberBlock.test`,
 * and the ordinary card in `SessionFeedCard.test`.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import Onyx from 'react-native-onyx';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import type {FeedPerson} from '@components/SessionFeed/getFeedPerson';
import getPeopleLines from '@components/SessionFeed/getPeopleLines';
import JoinedFeedCard from '@components/SessionFeed/JoinedFeedCard';
import SessionFeedCard from '@components/SessionFeed/SessionFeedCard';
import SessionFeedMenu from '@components/SessionFeed/SessionFeedMenu';
import type {SessionPhotoViewerProps} from '@components/SessionPhotoViewer/types';
import {PALETTES} from '@libs/SessionColorPalettes';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import {leaveJoinedSession} from '@userActions/JoinedSession';
import * as SessionPhotoActions from '@userActions/SessionPhoto';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  Preferences,
  Profile,
  SessionPhotos,
} from '@src/types/onyx';

type MeasuredText = {
  children: string;
  onLines: (lines: Array<{text: string; width: number}>) => void;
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
// Names in a sentence are what this is about, so those are the app's own.
jest.mock('@hooks/useLocalize', () => {
  const {default: en} = jest.requireActual<{
    default: {
      homeScreen: {
        feed: {joined: Record<string, (params: unknown) => string>};
      };
    };
  }>('@src/languages/en');
  return {
    __esModule: true,
    default: () => ({
      translate: (key: string, params?: Record<string, unknown>) => {
        const joined = /^homeScreen\.feed\.joined\.(\w+)$/.exec(key);
        if (joined) {
          return en.homeScreen.feed.joined[joined[1]](params);
        }
        if (key === 'common.you') {
          return 'You';
        }
        return params ? `${key}:${JSON.stringify(params)}` : key;
      },
      preferredLocale: 'en',
    }),
  };
});
jest.mock('@hooks/useIsStillInFront', () => ({
  __esModule: true,
  default: () => () => true,
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ProfileImage', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({photoUrl}: {photoUrl?: string}) => (
      <View testID={`face-${photoUrl}`} />
    ),
  };
});
jest.mock('@components/ScrollView', () => {
  const {ScrollView} = jest.requireActual<{
    ScrollView: React.ComponentType;
  }>('react-native');
  return {__esModule: true, default: ScrollView};
});
jest.mock('@components/SwipeBackThroughPager', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactElement}) => children,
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
    Image: ({source, onError}: {source: unknown; onError?: () => void}) => (
      <View testID="photo" source={source} onError={onError} />
    ),
  };
});
// Only a device lays text out, so a test says how many lines it took.
const mockTextLines = jest.fn<null, [MeasuredText]>(() => null);
jest.mock('@components/SessionFeed/TextLines', () => ({
  __esModule: true,
  default: (props: MeasuredText) => mockTextLines(props),
}));
// The viewer has its own tests; here it's what a card opens it with.
const mockViewer = jest.fn<null, [SessionPhotoViewerProps]>(() => null);
jest.mock('@components/SessionPhotoViewer', () => ({
  __esModule: true,
  default: (props: SessionPhotoViewerProps) => mockViewer(props),
}));
jest.mock('@components/ConfirmModal', () => {
  const {Text, View} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  const {useEffect, useRef} = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
    useRef: <T>(value: T) => {current: T};
  }>('react');
  return {
    __esModule: true,
    default: function ConfirmModal({
      isVisible,
      prompt,
      onConfirm,
      onCancel,
      onModalHide,
    }: {
      isVisible: boolean;
      prompt: string;
      onConfirm: () => void;
      onCancel: () => void;
      onModalHide?: () => void;
    }) {
      // Gone at once, with no animation.
      const wasVisible = useRef(false);
      useEffect(() => {
        if (wasVisible.current && !isVisible) {
          onModalHide?.();
        }
        wasVisible.current = isVisible;
      }, [isVisible, onModalHide]);
      return isVisible ? (
        <View testID="confirm">
          <Text>{prompt}</Text>
          <Text testID="confirm-yes" onPress={onConfirm} />
          <Text testID="confirm-no" onPress={onCancel} />
        </View>
      ) : null;
    },
  };
});
jest.mock('@components/PopoverMenu', () => {
  const {Text, View} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      menuItems,
    }: {
      menuItems: Array<{text: string; onSelected: () => void}>;
    }) => (
      <View>
        {menuItems.map(({text, onSelected}) => (
          <Text key={text} testID="menu-row" onPress={onSelected}>
            {text}
          </Text>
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
jest.mock('@userActions/SessionPhoto', () => ({
  __esModule: true,
  fetchSessionPhotoUrls: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@userActions/JoinedSession', () => ({
  __esModule: true,
  leaveJoinedSession: jest.fn(() => Promise.resolve({kind: 'ok'})),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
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

/** The strips and the photos aren't there for a screen reader. */
const HIDDEN = {includeHiddenElements: true};
const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 26, 12);
const NAMES = {
  me: 'Petra',
  kuba: 'Kuba',
  jana: 'Jana',
  terka: 'Terka',
  adam: 'Adam',
};

const UNITS = {
  small_beer: 0.5,
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0.5,
  wine: 1,
};
const makePreferences = (palette = PALETTES.classic) =>
  ({
    units_to_colors: {yellow: 5, orange: 10},
    drinks_to_units: UNITS,
    session_color_palette: palette,
  }) as unknown as Preferences;

/** Somebody's evening of `beers` beers, theirs by the user's name for them. */
function person(
  who: keyof typeof NAMES,
  beers: number,
  session: Partial<DrinkingSession> = {},
  preferences = makePreferences(),
): FeedPerson {
  return {
    item: {
      ownerID: who,
      sessionId: `${who}-session`,
      isOwn: who === 'me',
      joinedID: 'joined-1',
      session: {
        schema_version: 2,
        name: `${who} was out`,
        type: 'live',
        start_time: NOW - 20 * HOUR,
        end_time: NOW - 17 * HOUR,
        timezone: 'Europe/Prague',
        entries:
          beers > 0
            ? {
                e1: {
                  ts: NOW - 19 * HOUR,
                  key: 'beer',
                  count: beers,
                  source: 'phone',
                  author_uid: who,
                  target_uid: who,
                  created_at: NOW,
                },
              }
            : undefined,
        ...session,
      },
    },
    profile: {display_name: NAMES[who], photo_url: who},
    preferences,
  };
}

function styleOf({props}: ReturnType<typeof screen.getByTestId>): ViewStyle {
  return StyleSheet.flatten((props as {style?: StyleProp<ViewStyle>}).style);
}

/** Photos added this many hours after the evening began, signed or not. */
function makePhotos(who: string, hours: number[], isSigned = true) {
  return Object.fromEntries<SessionPhotos[string]>(
    hours.map(hour => [
      `${who}-${hour}`,
      {
        path: `${who}/${hour}`,
        w: 1200,
        h: 900,
        added_at: NOW - (20 - hour) * HOUR,
        added_by: who,
        ...(isSigned && {
          url: `https://photos/${who}/${hour}`,
          expires_at: Date.now() + HOUR,
        }),
      },
    ]),
  );
}

const onOpen = jest.fn();
const onOpenProfile = jest.fn();
const onOpenJoined = jest.fn();
const onOpenMenu = jest.fn();

const card = (people: FeedPerson[], now = NOW) => (
  <JoinedFeedCard
    joinedID="joined-1"
    people={people}
    now={now}
    onOpen={onOpen}
    onOpenProfile={onOpenProfile}
    onOpenJoined={onOpenJoined}
    onOpenMenu={onOpenMenu}
  />
);

const row = (who: string) =>
  screen.getByTestId(`session-feed-joint-row-${who}-session`);
const who = () => screen.getByTestId('session-feed-joint-who-joined-1');
const labelOf = (element: {props: Record<string, unknown>}) =>
  element.props.accessibilityLabel as string;

/** Lay the texts out: the ones named here take two lines, the rest one. */
function layOut(tooLong: string[]) {
  const measured = new Map(
    mockTextLines.mock.calls.map(([props]) => [props.children, props]),
  );
  act(() =>
    measured.forEach(({children, onLines}) =>
      onLines(
        Array.from({length: tooLong.includes(children) ? 2 : 1}, () => ({
          text: children,
          width: 100,
        })),
      ),
    ),
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOf('@hooks/useTheme').mockReturnValue(theme);
  mockOf('@hooks/useThemeStyles').mockReturnValue(styles);
  mockOf('@hooks/useStyleUtils').mockReturnValue(
    createStyleUtils(theme, styles),
  );
  mockOf('@hooks/useCurrentUserPreferences').mockReturnValue(undefined);
});

describe('getPeopleLines', () => {
  it('names up to three, and from the fourth on two and how many more', () => {
    expect(getPeopleLines(['You', 'Kuba', 'Jana'])[0]).toEqual({
      names: ['You', 'Kuba', 'Jana'],
      othersCount: 0,
    });
    expect(getPeopleLines(['You', 'Kuba', 'Jana', 'Adam'])[0]).toEqual({
      names: ['You', 'Kuba'],
      othersCount: 2,
    });
  });

  it('gets shorter by a name at a time, and never drops anybody unsaid', () => {
    expect(getPeopleLines(['You', 'Kuba', 'Jana']).slice(1)).toEqual([
      {names: ['You', 'Kuba'], othersCount: 1},
      {names: ['You'], othersCount: 2},
    ]);
  });

  it('counts somebody whose name is not known', () => {
    expect(getPeopleLines(['You', '', 'Jana'])[0]).toEqual({
      names: ['You', 'Jana'],
      othersCount: 1,
    });
  });
});

describe('who and when', () => {
  it('names everybody over the name and day of the first session', () => {
    render(card([person('me', 1), person('kuba', 2), person('jana', 3)]));
    expect(screen.getByTestId('session-feed-joint-names')).toHaveTextContent(
      'You, Kuba and Jana',
    );
    expect(within(who()).getByText(/^me was out · /)).toBeTruthy();
    expect(labelOf(who())).toMatch(/^You, Kuba and Jana, me was out, /);
  });

  it("names the first session and its day by its owner's hour, like their own card", async () => {
    Onyx.init({keys: ONYXKEYS});
    await act(() =>
      Onyx.multiSet({
        [ONYXKEYS.CONFIG]: {feature_flags: {DAY_BOUNDARY: true}},
        [ONYXKEYS.PREFERENCES]: {day_start_hour: 0},
      }),
    );
    // Saturday 07:00 in Prague
    const start = Date.UTC(2026, 11, 12, 6);
    const early = {name: '', start_time: start, end_time: start + HOUR};
    /** The name and the day on the card of both, and on the first one's own. */
    const wordsWith = (hours: Array<Preferences['day_start_hour']>) => {
      const [first, second] = hours.map((hour, index) =>
        person(index === 0 ? 'kuba' : 'jana', 1, early, {
          ...makePreferences(),
          day_start_hour: hour,
        }),
      );
      const joint = render(card([first, second]));
      const [, ...jointWords] = labelOf(who()).split(', ');
      joint.unmount();
      const own = render(
        <SessionFeedCard
          item={first.item}
          profile={first.profile}
          preferences={first.preferences}
          now={NOW}
          onOpen={onOpen}
        />,
      );
      const [, ...ownWords] = labelOf(
        screen.getByTestId('session-feed-card-kuba-session'),
      ).split(', ');
      own.unmount();
      expect(jointWords.slice(0, 2)).toEqual(ownWords.slice(0, 2));
      return jointWords;
    };
    const [nameByEight, dayByEight] = wordsWith([8, 0]);
    const [nameByMidnight, dayByMidnight] = wordsWith([0, 8]);
    expect(nameByEight).toBe('Friday night');
    expect(nameByMidnight).toBe('Saturday morning');
    expect(dayByEight).not.toBe(dayByMidnight);
    await act(() => Onyx.clear());
  });

  it('shows three faces at most, the first ones', () => {
    render(
      card([
        person('me', 1),
        person('kuba', 1),
        person('jana', 1),
        person('terka', 1),
      ]),
    );
    expect(
      within(who())
        .getAllByTestId(/^face-/)
        .map(face => face.props.testID as string),
    ).toEqual(['face-me', 'face-kuba', 'face-jana']);
    expect(screen.getByTestId('session-feed-joint-names')).toHaveTextContent(
      'You, Kubaand 2 others',
    );
    expect(labelOf(who())).toMatch(/^You, Kuba and 2 others, /);
  });

  it('says fewer names when they do not fit, all of them to a screen reader', () => {
    render(card([person('me', 1), person('kuba', 2), person('jana', 3)]));
    layOut(['You, Kuba and Jana']);
    expect(screen.getByTestId('session-feed-joint-names')).toHaveTextContent(
      'You, Kubaand 1 other',
    );
    layOut(['You, Kuba and Jana', 'You, Kuba and 1 other']);
    expect(screen.getByTestId('session-feed-joint-names')).toHaveTextContent(
      'Youand 2 others',
    );
    expect(labelOf(who())).toMatch(/^You, Kuba and Jana, /);
  });
});

describe('the rows', () => {
  it('has one for each, with their own number, drinks and strip', () => {
    render(card([person('me', 3), person('kuba', 7)]));
    expect(
      screen
        .getAllByTestId('session-number-units')
        .map(units => units.props.children as number),
    ).toEqual([3, 7]);
    expect(screen.getAllByTestId('session-number-scale', HIDDEN)).toHaveLength(
      2,
    );
    expect(within(row('me')).getByTestId('session-feed-owner')).toBeTruthy();
    expect(labelOf(row('me'))).toMatch(
      /^You, 3 sessionNumbers\.units.*, .*beer.*3/,
    );
    expect(labelOf(row('kuba'))).toMatch(/^Kuba, 7 sessionNumbers\.units/);
  });

  it('says of nobody how long their session ran', () => {
    render(
      card([
        person('me', 3),
        person('kuba', 2, {
          ongoing: true,
          start_time: NOW - HOUR,
          end_time: NOW - HOUR,
        }),
      ]),
    );
    expect(screen.queryByTestId('session-number-duration')).toBeNull();
    expect(labelOf(row('me'))).not.toMatch(/\d+h \d+m/);
    expect(labelOf(row('kuba'))).not.toContain('sessionNumbers.soFar');
  });

  it('keeps the drinks on one line, so every row is as high as the next', () => {
    render(card([person('me', 3), person('kuba', 7)]));
    const drinks = within(row('me')).getByTestId('session-number-drinks');
    expect(styleOf(drinks)).toEqual(
      expect.objectContaining({flexWrap: 'nowrap', flexShrink: 1}),
    );
  });

  it('says who is still out, and that only you see yours', () => {
    render(
      card([
        person('me', 1, {visibility: 'private'}),
        person('kuba', 2, {
          ongoing: true,
          start_time: NOW - HOUR,
          end_time: NOW - HOUR,
        }),
        person('jana', 2, {visibility: 'private'}),
      ]),
    );
    expect(within(row('me')).getByTestId('session-feed-private')).toBeTruthy();
    expect(within(row('me')).queryByTestId('session-feed-live')).toBeNull();
    expect(within(row('kuba')).getByTestId('session-feed-live')).toBeTruthy();
    // What's stored with a friend's session is theirs to know.
    expect(
      within(row('jana')).queryByTestId('session-feed-private'),
    ).toBeNull();
    expect(labelOf(row('me'))).toContain('homeScreen.feed.onlyYou');
    expect(labelOf(row('kuba'))).toContain('homeScreen.feed.live');
  });

  it("draws each strip in its owner's colours, and yours for all if you say so", () => {
    const people = [
      person('me', 2),
      person('kuba', 2, {}, makePreferences(PALETTES.ocean)),
    ];
    const getColors = () =>
      screen
        .getAllByTestId('session-number-block-0-fill', HIDDEN)
        .map(fill => styleOf(fill).backgroundColor);
    render(card(people));
    expect(getColors()).toEqual([
      PALETTES.classic.yellow,
      PALETTES.ocean.yellow,
    ]);

    mockOf('@hooks/useCurrentUserPreferences').mockReturnValue({
      ...makePreferences(PALETTES.sunset),
      use_own_palette_for_others: true,
    });
    render(card(people));
    expect(getColors()).toEqual([
      PALETTES.sunset.yellow,
      PALETTES.sunset.yellow,
    ]);
  });

  it('says a blackout to a screen reader, and shows nothing drunk as 0', () => {
    render(card([person('me', 4, {blackout: true}), person('kuba', 0)]));
    expect(labelOf(row('me'))).toContain('liveSessionScreen.blackout');
    expect(
      within(row('me')).getByTestId('session-number-blackout', HIDDEN),
    ).toBeTruthy();
    expect(labelOf(row('kuba'))).toMatch(/^Kuba, 0 sessionNumbers\.units/);
  });

  it('rounds the corners of the last strip only', () => {
    // A blackout is one piece from corner to corner.
    render(
      card([
        person('me', 4, {blackout: true}),
        person('kuba', 4, {blackout: true}),
      ]),
    );
    const radii = screen
      .getAllByTestId('session-number-blackout-fill', HIDDEN)
      .map(fill => styleOf(fill).borderBottomLeftRadius);
    expect(radii[0]).toBe(0);
    expect(radii[1]).toBeGreaterThan(0);
  });

  it('shows four at most: with more, three and how many there are still', () => {
    const four = [
      person('me', 1),
      person('kuba', 1),
      person('jana', 1),
      person('terka', 1),
    ];
    render(card(four));
    expect(screen.getAllByTestId(/^session-feed-joint-row-/)).toHaveLength(4);
    expect(screen.queryByTestId('session-feed-joint-more-joined-1')).toBeNull();

    render(card([...four, person('adam', 1)]));
    expect(screen.getAllByTestId(/^session-feed-joint-row-/)).toHaveLength(3);
    expect(
      screen.getByTestId('session-feed-joint-more-joined-1'),
    ).toHaveTextContent('2 more');
  });
});

describe('where a tap goes', () => {
  const people = [
    person('me', 1),
    person('kuba', 1),
    person('jana', 1),
    person('terka', 1),
    person('adam', 1),
  ];

  it("opens a person's own session from their row", () => {
    render(card(people));
    fireEvent.press(row('kuba'));
    expect(onOpen).toHaveBeenCalledWith(people[1].item);
    expect(onOpenJoined).not.toHaveBeenCalled();
  });

  it("opens a person's profile from the face in their row, and from nothing else", () => {
    render(card(people));
    fireEvent.press(within(row('kuba')).getByTestId('face-kuba'));
    expect(onOpenProfile.mock.calls).toEqual([['kuba']]);
    expect(onOpen).not.toHaveBeenCalled();

    // The name is a good part of the button for their session.
    fireEvent.press(within(row('kuba')).getByText('Kuba'));
    expect(onOpen).toHaveBeenCalledWith(people[1].item);
    // The faces on top are everybody's.
    fireEvent.press(within(who()).getByTestId('face-kuba'));
    expect(onOpenJoined).toHaveBeenCalledWith('joined-1');
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
  });

  it('opens the page with everybody from the top row and from the rest', () => {
    render(card(people));
    fireEvent.press(who());
    fireEvent.press(screen.getByTestId('session-feed-joint-more-joined-1'));
    expect(onOpenJoined).toHaveBeenCalledTimes(2);
    expect(onOpenJoined).toHaveBeenCalledWith('joined-1');
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('has "..." for your own session, and none among friends', () => {
    render(card(people));
    fireEvent.press(screen.getByTestId('session-feed-menu-me-session'));
    expect(onOpenMenu).toHaveBeenCalledWith(people[0].item);
    expect(onOpenJoined).not.toHaveBeenCalled();

    render(card(people.slice(1)));
    expect(screen.queryByTestId(/^session-feed-menu-/)).toBeNull();
  });

  it('keeps every button beside the others, never inside one', () => {
    render(card(people));
    const buttons = [
      ...screen.getAllByTestId(/^session-feed-joint-(row|who|more)-/),
      screen.getByTestId('session-feed-menu-me-session'),
    ];
    expect(buttons).toHaveLength(6);
    // The one it finds is the button itself.
    buttons.forEach(button =>
      expect(within(button).queryAllByRole('button')).toHaveLength(1),
    );
  });
});

describe('the photos', () => {
  const people = [
    person('me', 1),
    person('kuba', 2, {photos: makePhotos('kuba', [1, 5])}),
    person('jana', 3, {photos: makePhotos('jana', [3])}),
  ];
  const photoBlock = () =>
    screen.getByTestId('session-feed-photos-joined-1', HIDDEN);
  const swipeTo = (page: number) =>
    fireEvent.scroll(
      screen.UNSAFE_getByProps({pagingEnabled: true, horizontal: true}),
      {nativeEvent: {contentOffset: {x: page * 300, y: 0}}},
    );
  const layOutPhotos = () =>
    fireEvent(photoBlock(), 'layout', {
      nativeEvent: {layout: {width: 300, height: 225, x: 0, y: 0}},
    });
  const getText = (id: string) => screen.getByTestId(id, HIDDEN);

  it('has none without any', () => {
    render(card([person('me', 1), person('jana', 1)]));
    expect(screen.queryByTestId(/^session-feed-photos-/, HIDDEN)).toBeNull();
  });

  it("puts everybody's in one row, the oldest first, and says whose each is", () => {
    render(card(people));
    layOutPhotos();
    const owner = 'session-feed-joint-photo-owner-joined-1';
    const count = 'session-feed-photo-count-joined-1';
    expect(getText(owner)).toHaveTextContent('Kuba');
    expect(getText(count)).toHaveTextContent('1/3');
    swipeTo(1);
    expect(getText(owner)).toHaveTextContent('Jana');
    expect(getText(count)).toHaveTextContent('2/3');
    swipeTo(2);
    expect(getText(owner)).toHaveTextContent('Kuba');
  });

  it('leaves them out for a screen reader, whom a row takes to them', () => {
    render(card(people));
    expect(screen.queryByTestId('session-feed-photos-joined-1')).toBeNull();
  });

  const openLastPhoto = () => {
    render(card(people));
    layOutPhotos();
    const pages = within(photoBlock()).UNSAFE_getAllByProps({
      accessible: false,
    });
    // The last one, Kuba's second.
    fireEvent.press(pages[pages.length - 1]);
  };
  const viewer = () => mockViewer.mock.lastCall?.[0];

  it("opens everybody's photos in the viewer, at the one that was tapped", () => {
    openLastPhoto();
    expect(viewer()?.photos.map(({id}) => id)).toEqual([
      'kuba-1',
      'jana-3',
      'kuba-5',
    ]);
    expect(viewer()?.initialIndex).toBe(2);
    expect(viewer()?.ownerID).toBe('kuba');
    expect(viewer()?.sessionId).toBe('kuba-session');
    expect(viewer()?.numbers.units).toBe(2);
    expect(onOpenJoined).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('is about whoever the photo on screen in the viewer belongs to', () => {
    openLastPhoto();
    act(() => viewer()?.onIndexChange?.(1));
    expect(viewer()?.ownerID).toBe('jana');
    expect(viewer()?.sessionId).toBe('jana-session');
    expect(viewer()?.numbers.units).toBe(3);
    // The photos stay where they are.
    expect(viewer()?.photos).toHaveLength(3);
    act(() => viewer()?.onIndexChange?.(0));
    expect(viewer()?.ownerID).toBe('kuba');
    expect(viewer()?.numbers.units).toBe(2);
  });

  it('says in the viewer whose photo it is, and not how long they were out', () => {
    openLastPhoto();
    expect(viewer()?.numbers.durationMs).toBeUndefined();
    // The viewer is drawn elsewhere; here it's what it was handed to draw.
    render(viewer()?.owner as React.ReactElement);
    expect(screen.getByTestId('session-photo-viewer-owner')).toHaveTextContent(
      'Kuba',
    );
  });

  it('asks only for the urls it was not sent, once for each session', () => {
    const mixed = [
      person('me', 1, {photos: makePhotos('me', [2, 4], false)}),
      person('kuba', 2, {photos: makePhotos('kuba', [1])}),
    ];
    const {rerender} = render(card(mixed));
    rerender(card(mixed, NOW + 1));
    expect(SessionPhotoActions.fetchSessionPhotoUrls).toHaveBeenCalledTimes(1);
    expect(SessionPhotoActions.fetchSessionPhotoUrls).toHaveBeenCalledWith(
      'me-session',
      undefined,
    );
  });
});

describe('drawing it again', () => {
  // The first thing a card asks for on every draw.
  const countDraws = () => mockOf('@hooks/useTheme').mock.calls.length;

  it('waits for something on it to change', () => {
    const people = [person('me', 1), person('kuba', 2)];
    const {rerender} = render(card(people));
    const before = countDraws();
    // The list makes the people anew every time.
    rerender(card(people.map(one => ({...one, item: {...one.item}}))));
    expect(countDraws()).toBe(before);
  });

  it.each<[string, (people: FeedPerson[]) => FeedPerson[], number]>([
    [
      "somebody's session",
      ([me, kuba]) => [me, {...kuba, item: person('kuba', 3).item}],
      NOW,
    ],
    [
      "somebody's profile",
      ([me, kuba]) => [me, {...kuba, profile: {...kuba.profile} as Profile}],
      NOW,
    ],
    [
      "somebody's preferences",
      ([me, kuba]) => [me, {...kuba, preferences: makePreferences()}],
      NOW,
    ],
    ['one more person', people => [...people, person('jana', 1)], NOW],
    ['the time', people => people, NOW + 60_000],
  ])('follows %s', (_name, change, now) => {
    const people = [person('me', 1), person('kuba', 2)];
    const {rerender} = render(card(people));
    const before = countDraws();
    rerender(card(change(people), now));
    expect(countDraws()).toBeGreaterThan(before);
  });
});

describe('the menu of a joint card', () => {
  const {item, profile, preferences} = person('me', 1);
  const openMenu = (isOnJoinedCard: boolean) =>
    render(
      <SessionFeedMenu
        item={item}
        profile={profile}
        preferences={preferences}
        isVisible
        isOnJoinedCard={isOnJoinedCard}
        onClose={jest.fn()}
      />,
    );
  const getRows = () =>
    screen
      .getAllByTestId('menu-row')
      .map(menuRow => menuRow.props.children as string);

  it("is your session's, with a way out above deleting it", () => {
    openMenu(true);
    expect(getRows().slice(-2)).toEqual([
      'joinedSessionPage.leave',
      'sessionMenu.delete',
    ]);
  });

  it('has no way out on an ordinary card', () => {
    openMenu(false);
    expect(getRows()).not.toContain('joinedSessionPage.leave');
  });

  it('asks before it takes you out', async () => {
    openMenu(true);
    fireEvent.press(screen.getByText('joinedSessionPage.leave'));
    expect(screen.getByText('joinedSessionPage.leavePrompt')).toBeTruthy();
    fireEvent.press(screen.getByTestId('confirm-no'));
    expect(screen.queryByTestId('confirm')).toBeNull();
    expect(leaveJoinedSession).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText('joinedSessionPage.leave'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-yes'));
    });
    expect(leaveJoinedSession).toHaveBeenCalledWith('me-session');
    expect(screen.queryByTestId('confirm')).toBeNull();
  });

  it('says so when it did not work', async () => {
    const {raiseAppError} = jest.requireMock<{raiseAppError: jest.Mock}>(
      '@libs/ErrorUtils',
    );
    jest.mocked(leaveJoinedSession).mockResolvedValueOnce({kind: 'offline'});
    openMenu(true);
    fireEvent.press(screen.getByText('joinedSessionPage.leave'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-yes'));
    });
    expect(raiseAppError).toHaveBeenCalledWith(
      'session/leave-joined-failed',
      expect.any(Error),
    );
  });
});
