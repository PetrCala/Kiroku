/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The page behind a joint card (docs/joined-sessions.md, 8.2): whose sessions it
 * lists, what a row says, who's under them, and what the page says when there
 * are none to show. How the photos work is in `JoinedFeedCard.test`, how old
 * numbers are in `useJoinedEntriesAge.test`, and what the device holds of the
 * sessions in the tests of `useJoinedEntries`.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, TextStyle, ViewStyle} from 'react-native';
import Onyx from 'react-native-onyx';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import type {FeedPerson} from '@components/SessionFeed/getFeedPerson';
import type {JoinedEntriesState} from '@hooks/useJoinedEntries';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionFeedItem} from '@libs/SessionFeed';
import JoinedSessionScreen from '@screens/JoinedSession/JoinedSessionScreen';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import {
  leaveJoinedSession,
  openJoinedEntries,
} from '@userActions/JoinedSession';
import type {JoinedSessionResult} from '@userActions/JoinedSession';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, JoinedSession} from '@src/types/onyx';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getTextColorStyle: (color: string) => ({color})}),
}));
// What the rows say is half of this, so the texts are the app's own.
let mockLocale: 'en' | 'cs_cz' = 'en';
jest.mock('@hooks/useLocalize', () => {
  const {translate} = jest.requireActual<{
    translate: (locale: string, key: string, params?: unknown) => string;
  }>('@libs/Localize');
  return {
    __esModule: true,
    default: () => ({
      translate: (key: string, params?: unknown) =>
        translate(mockLocale, key, params),
      preferredLocale: mockLocale,
    }),
  };
});
// Times are in the account's timezone.
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useJoinedEntries', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useJoinedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useOpenJoinedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useJoinedEntriesAge', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useNetwork', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: jest.fn(),
}));
let mockUserDataList: Record<string, unknown> = {};
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => mockUserDataList,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserDataList.me ?? {},
}));
let mockIsStillInFront = true;
jest.mock('@hooks/useIsStillInFront', () => ({
  __esModule: true,
  default: () => () => mockIsStillInFront,
}));
let mockIsFocused = true;
jest.mock('@react-navigation/native', () => {
  const {useEffect} = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
  }>('react');
  return {
    __esModule: true,
    useIsFocused: () => mockIsFocused,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/JoinedSession/JoinedFriendRow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: jest.requireActual<{ScrollView: React.ComponentType}>('react-native')
    .ScrollView,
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
// Only a device lays text out.
jest.mock('@components/SessionFeed/TextLines', () => ({
  __esModule: true,
  default: () => null,
}));
const mockPhotos = jest.fn<null, [{joinedID: string; people: FeedPerson[]}]>(
  () => null,
);
jest.mock('@components/SessionFeed/JoinedFeedPhotos', () => ({
  __esModule: true,
  default: (props: {joinedID: string; people: FeedPerson[]}) =>
    mockPhotos(props),
}));
type MenuProps = {item: SessionFeedItem; isVisible: boolean};
const mockMenu = jest.fn<null, [MenuProps]>(() => null);
jest.mock('@components/SessionFeed/SessionFeedMenu', () => ({
  __esModule: true,
  default: (props: MenuProps) => mockMenu(props),
}));
jest.mock('@components/SessionFeed/SessionFeedSkeleton', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({testID}: {testID: string}) => <View testID={testID} />,
  };
});
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      title,
      onBackButtonPress,
    }: {
      title: string;
      onBackButtonPress: () => void;
    }) => (
      <Text testID="title" onPress={onBackButtonPress}>
        {title}
      </Text>
    ),
  };
});
jest.mock('@components/Button', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      testID,
    }: {
      text: string;
      onPress: () => void;
      testID: string;
    }) => (
      <Text testID={testID} onPress={onPress}>
        {text}
      </Text>
    ),
  };
});
jest.mock('@components/ConfirmModal', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  const {useEffect, useRef} = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
    useRef: <T>(value: T) => {current: T};
  }>('react');
  return {
    __esModule: true,
    default: function ConfirmModal({
      isVisible,
      onConfirm,
      onModalHide,
    }: {
      isVisible: boolean;
      onConfirm: () => void;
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
        <Text testID="confirm-yes" onPress={onConfirm} />
      ) : null;
    },
  };
});
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <View testID="not-found" />};
});
jest.mock('@userActions/JoinedSession', () => ({
  __esModule: true,
  leaveJoinedSession: jest.fn(),
  openJoinedEntries: jest.fn(),
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
);
const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;

const NOW = Date.UTC(2026, 11, 26, 12);
const HOUR = 60 * 60 * 1000;
const PREFERENCES = {
  drinks_to_units: {beer: 1},
  units_to_colors: {yellow: 5, orange: 10},
};
const HIDDEN = {includeHiddenElements: true};

const beers = (count: number) => ({
  e1: {
    ts: Date.UTC(2026, 11, 25, 20),
    key: 'beer' as const,
    count,
    source: 'phone' as const,
    author_uid: 'x',
    target_uid: 'x',
    created_at: 1,
  },
});

const part = (
  who: string,
  session: Partial<DrinkingSession> = {},
): SessionFeedItem => ({
  ownerID: who,
  sessionId: `${who}-session`,
  isOwn: who === 'me',
  joinedID: 'j1',
  session: {
    schema_version: 2,
    start_time: Date.UTC(2026, 11, 25, 19),
    end_time: Date.UTC(2026, 11, 25, 22),
    timezone: 'Europe/Prague',
    ...session,
  },
});

const NOTHING: JoinedEntriesState = {
  parts: [],
  others: [],
  ownSessionId: undefined,
  hasLoaded: false,
};
const TOGETHER: JoinedEntriesState = {
  parts: [part('me'), part('kuba'), part('jana')],
  others: [],
  ownSessionId: 'me-session',
  hasLoaded: true,
};
const stranger = (userID: string, name: string) => ({
  userID,
  profile: {display_name: name, photo_url: ''},
});

const setEntries = (entries: Partial<JoinedEntriesState>) =>
  mockOf('@hooks/useJoinedEntries').mockReturnValue({...NOTHING, ...entries});
const setOffline = (isOffline: boolean) =>
  mockOf('@hooks/useNetwork').mockReturnValue({isOffline});
const setRead = (kind: string) =>
  jest
    .mocked(openJoinedEntries)
    .mockResolvedValue({kind} as JoinedSessionResult);

type ScreenProps = React.ComponentProps<typeof JoinedSessionScreen>;
const page = (
  <JoinedSessionScreen
    route={{params: {joinedId: 'j1'}} as unknown as ScreenProps['route']}
    navigation={{} as ScreenProps['navigation']}
  />
);
/** Open the page and wait for what it reads. */
async function open() {
  const result = render(page);
  await act(async () => {});
  return result;
}

/** Somebody who is out right now, since two hours ago. */
const running = (who: string, session: Partial<DrinkingSession> = {}) =>
  part(who, {ongoing: true, start_time: NOW - 2 * HOUR, ...session});
/** The link, with those who have ended and when. */
const linkOf = (
  people: string[],
  ended: Record<string, number> = {},
): JoinedSession => ({
  id: 'j1',
  members: Object.fromEntries(
    people.map((userID, index) => [
      userID,
      {
        status: 'active',
        session_id: `${userID}-session`,
        joined_at: index + 1,
        ...(ended[userID] && {ended_at: ended[userID]}),
      },
    ]),
  ),
});
const setLink = (link: JoinedSession | undefined) =>
  mockOf('@hooks/useJoinedSession').mockReturnValue(link);
const setAge = (asOf?: number | null, statedAsOf?: number | null) =>
  mockOf('@hooks/useJoinedEntriesAge').mockReturnValue({
    isCurrent: asOf === undefined,
    asOf,
    statedAsOf,
  });

const getRows = () =>
  screen
    .getAllByTestId(/^joined-page-part-/)
    .map(row => (row.props.testID as string).replace('joined-page-part-', ''));
const row = (who: string) => screen.getByTestId(`joined-page-part-${who}`);
const labelOf = (who: string) =>
  screen.getByTestId(`joined-page-open-${who}`).props
    .accessibilityLabel as string;
const at = (time: number) => DateUtils.getLocalizedTime(time);

beforeEach(() => {
  jest.clearAllMocks();
  mockIsFocused = true;
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  mockLocale = 'en';
  mockOf('@hooks/useTheme').mockReturnValue(theme);
  mockOf('@hooks/useThemeStyles').mockReturnValue(createStyles(theme));
  mockOf('@hooks/useCurrentUserPreferences').mockReturnValue(PREFERENCES);
  mockUserDataList = Object.fromEntries(
    ['me', 'kuba', 'jana'].map(who => [
      who,
      {
        profile: {display_name: `${who[0].toUpperCase()}${who.slice(1)}`},
        preferences: PREFERENCES,
      },
    ]),
  );
  setLink(linkOf(['me', 'kuba', 'jana']));
  setAge();
  mockOf('@hooks/useJoinedSessionsEnabled').mockReturnValue(true);
  jest.mocked(leaveJoinedSession).mockResolvedValue({kind: 'ok'});
  mockIsStillInFront = true;
  setEntries(TOGETHER);
  setOffline(false);
  setRead('ok');
});
afterEach(() => jest.restoreAllMocks());

describe('everybody there', () => {
  it('has a row for each in the order it was given, under the day', async () => {
    await open();
    expect(getRows()).toEqual(['me', 'kuba', 'jana']);
    expect(mockOf('@hooks/useOpenJoinedSession')).toHaveBeenLastCalledWith(
      undefined,
    );
    expect(screen.getByTestId('title')).toHaveTextContent('Dec 25');
    expect(openJoinedEntries).toHaveBeenCalledTimes(1);
    expect(openJoinedEntries).toHaveBeenCalledWith('j1');
  });

  it("is titled with the first one's day by their own hour, as on the card", async () => {
    Onyx.init({keys: ONYXKEYS});
    await act(() =>
      Onyx.multiSet({[ONYXKEYS.CONFIG]: {feature_flags: {DAY_BOUNDARY: true}}}),
    );
    // 01:30 on Friday in Prague
    const early = {
      type: 'live' as const,
      start_time: Date.UTC(2026, 11, 25, 0, 30),
    };
    const kuba = {preferences: {...PREFERENCES, day_start_hour: 6}};
    mockUserDataList = {...mockUserDataList, kuba};
    setEntries({...TOGETHER, parts: [part('kuba', early), part('me', early)]});
    const {unmount} = await open();
    expect(screen.getByTestId('title')).toHaveTextContent('Dec 24');
    unmount();

    // Yours first: by your hour, which is midnight.
    setEntries({...TOGETHER, parts: [part('me', early), part('kuba', early)]});
    await open();
    expect(screen.getByTestId('title')).toHaveTextContent('Dec 25');
    await act(() => Onyx.clear());
  });

  it("opens each one's own page, and the live screen for yours while it runs", async () => {
    await open();
    fireEvent.press(screen.getByTestId('joined-page-open-kuba'));
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      'drinking-session/kuba-session/summary?ownerID=kuba',
    );
    fireEvent.press(screen.getByTestId('joined-page-open-me'));
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      'drinking-session/me-session/summary',
    );
    screen.unmount();

    setEntries({...TOGETHER, parts: [running('me'), part('kuba')]});
    await open();
    fireEvent.press(screen.getByTestId('joined-page-open-me'));
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      'drinking-session/me-session/live',
    );
  });

  it("opens anybody's profile from their face", async () => {
    await open();
    fireEvent.press(screen.getByTestId('joined-page-face-kuba'));
    expect(Navigation.navigate).toHaveBeenLastCalledWith('profile/kuba');
    fireEvent.press(screen.getByTestId('joined-page-face-me'));
    expect(Navigation.navigate).toHaveBeenLastCalledWith('profile/me');
    expect(Navigation.navigate).toHaveBeenCalledTimes(2);
  });

  it('has "..." on every row but yours while it still runs', async () => {
    setEntries({...TOGETHER, parts: [running('me'), running('kuba')]});
    await open();
    expect(screen.queryByTestId('session-feed-menu-me-session')).toBeNull();
    const menu = screen.getByTestId('session-feed-menu-kuba-session');
    expect(menu.props.accessibilityLabel).toBe('Options for Kuba');
    // A button beside the row's, never inside it.
    expect(
      within(screen.getByTestId('joined-page-open-kuba')).queryByTestId(
        'session-feed-menu-kuba-session',
      ),
    ).toBeNull();
    fireEvent.press(menu);
    const {item, isVisible} = mockMenu.mock.lastCall?.[0] ?? {};
    expect([item?.ownerID, isVisible]).toEqual(['kuba', true]);
  });

  it("has everybody's photos in one row on top, and none without any", async () => {
    await open();
    expect(mockPhotos).not.toHaveBeenCalled();
    screen.unmount();
    const photos = {p1: {path: 'p', w: 1, h: 1, added_at: 1, added_by: 'kuba'}};
    setEntries({...TOGETHER, parts: [part('me'), part('kuba', {photos})]});
    await open();
    const {joinedID, people} = mockPhotos.mock.lastCall?.[0] ?? {};
    expect(joinedID).toBe('j1');
    expect(people?.map(({item}) => item.ownerID)).toEqual(['me', 'kuba']);
  });

  it('reads them again on a pull and on coming back to it', async () => {
    const {rerender} = await open();
    await act(async () => {
      const {refreshControl} = screen.getByTestId('joined-page').props as {
        refreshControl: React.ReactElement<{onRefresh: () => void}>;
      };
      refreshControl.props.onRefresh();
    });
    expect(openJoinedEntries).toHaveBeenCalledTimes(2);

    mockIsFocused = false;
    rerender(React.cloneElement(page));
    mockIsFocused = true;
    rerender(React.cloneElement(page));
    await act(async () => {});
    expect(openJoinedEntries).toHaveBeenCalledTimes(3);
  });
});

describe("somebody's row", () => {
  it('has how much and what of an evening that is over, and not for how long', async () => {
    setEntries({
      ...TOGETHER,
      parts: [part('me', {entries: beers(4)}), part('kuba')],
    });
    await open();
    expect(row('me')).toHaveTextContent('You4units4');
    // Nobody is out, so nobody's end matters.
    expect(row('kuba')).toHaveTextContent('Kuba0units');
    expect(labelOf('me')).toBe('You, 4 units, Beer x4');
  });

  it('keeps the drinks on one line, so every row is as high as the next', async () => {
    setEntries({
      ...TOGETHER,
      parts: [part('me', {entries: beers(4)}), part('kuba')],
    });
    await open();
    const {style} = within(row('me')).getByTestId('session-number-drinks')
      .props as {style: StyleProp<ViewStyle>};
    expect(StyleSheet.flatten(style)).toEqual(
      expect.objectContaining({flexWrap: 'nowrap', flexShrink: 1}),
    );
  });

  it('has the name they gave it and what they wrote', async () => {
    setEntries({
      ...TOGETHER,
      parts: [
        part('me'),
        part('kuba', {
          name: 'Karaoke',
          caption: 'Never again',
          entries: beers(2),
        }),
      ],
    });
    await open();
    expect(row('kuba')).toHaveTextContent('Kuba2unitsKaraoke2Never again');
    expect(labelOf('kuba')).toBe(
      'Kuba, Karaoke, 2 units, Beer x2, Never again',
    );
  });

  it('says that only you see yours', async () => {
    setEntries({
      ...TOGETHER,
      parts: [part('me', {visibility: 'private'}), part('kuba')],
    });
    await open();
    expect(row('me')).toHaveTextContent(/^YouOnly you/);
    expect(labelOf('me')).toContain('Only you');
  });

  it('says a blackout to a screen reader', async () => {
    setEntries({
      ...TOGETHER,
      parts: [part('me'), part('kuba', {blackout: true})],
    });
    await open();
    expect(labelOf('kuba')).toContain('Blackout');
  });

  it('has no number until the factors for it are here', async () => {
    mockUserDataList = {kuba: {profile: {display_name: 'Kuba'}}};
    setEntries({
      ...TOGETHER,
      parts: [part('me'), part('kuba', {entries: beers(3)})],
    });
    await open();
    expect(
      within(row('kuba')).queryByTestId('session-number-units'),
    ).toBeNull();
    expect(labelOf('kuba')).toBe('Kuba');
  });
});

describe('while somebody is still out', () => {
  const ENDED_AT = NOW - HOUR;

  it('says who is, puts them before who has ended, and yours first', async () => {
    setEntries({
      ...TOGETHER,
      parts: [
        part('me', {start_time: NOW - 3 * HOUR, end_time: NOW - 2 * HOUR}),
        part('kuba', {start_time: NOW - 3 * HOUR, end_time: ENDED_AT}),
        running('jana', {entries: beers(3)}),
      ],
    });
    await open();
    expect(getRows()).toEqual(['me', 'jana', 'kuba']);
    expect(row('jana')).toHaveTextContent('JanaLive3units3');
    expect(row('kuba')).toHaveTextContent(`Kuba0unitsEnded at ${at(ENDED_AT)}`);
    expect(labelOf('kuba')).toBe(`Kuba, Ended at ${at(ENDED_AT)}, 0 units`);
  });

  it("takes an end from the link before it's in the session", async () => {
    setLink(linkOf(['me', 'kuba'], {kuba: ENDED_AT}));
    setEntries({...TOGETHER, parts: [running('me'), running('kuba')]});
    await open();
    expect(row('kuba')).toHaveTextContent(`Kuba0unitsEnded at ${at(ENDED_AT)}`);
    expect(labelOf('kuba')).toBe(`Kuba, Ended at ${at(ENDED_AT)}, 0 units`);
  });

  it('never says "Live" of old numbers, and keeps yours as they are', async () => {
    const seenAt = NOW - HOUR;
    setAge(seenAt, seenAt);
    setEntries({
      ...TOGETHER,
      parts: [running('me'), running('kuba', {entries: beers(3)})],
      others: [stranger('u1', 'Terka')],
    });
    setLink(linkOf(['me', 'kuba', 'u1']));
    await open();
    expect(row('me')).toHaveTextContent('YouLive0units');
    expect(row('kuba')).toHaveTextContent(`Kuba3unitsas of ${at(seenAt)}3`);
    expect(screen.getByTestId('joined-page-others')).toHaveTextContent(
      `Also thereTerkaas of ${at(seenAt)}`,
    );
    const colorOf = (who: string) => {
      const {style} = within(row(who)).getByTestId('session-number-units')
        .props as {style: StyleProp<TextStyle>};
      return StyleSheet.flatten(style).color;
    };
    expect([colorOf('me'), colorOf('kuba')]).toEqual([theme.text, theme.icon]);
  });

  it('mutes them before it says so, for as long as a read may take', async () => {
    setAge(NOW - HOUR);
    setEntries({
      ...TOGETHER,
      parts: [running('me'), running('kuba', {entries: beers(3)})],
    });
    await open();
    expect(row('kuba')).toHaveTextContent(/^KubaLive3units/);
    const {style} = within(row('kuba')).getByTestId(
      'session-number-scale',
      HIDDEN,
    ).props as {style: StyleProp<TextStyle>};
    expect(StyleSheet.flatten(style).opacity).toBeLessThan(1);
  });

  describe('and nobody knows from when their number is', () => {
    // Only the feed has them: offline, or after a first read that failed.
    beforeEach(() =>
      setEntries({
        ...TOGETHER,
        hasLoaded: false,
        parts: [
          running('me', {entries: beers(4)}),
          running('kuba', {entries: beers(3)}),
          part('jana', {
            start_time: NOW - 3 * HOUR,
            end_time: ENDED_AT,
            entries: beers(2),
          }),
        ],
      }),
    );
    const styleOf = (who: string, testID: string) => {
      const {style} = within(row(who)).getByTestId(testID, HIDDEN).props as {
        style: StyleProp<TextStyle>;
      };
      return StyleSheet.flatten(style);
    };

    it('mutes it, and says neither "Live" nor any time', async () => {
      setAge(null, null);
      await open();
      expect(mockOf('@hooks/useJoinedEntriesAge')).toHaveBeenLastCalledWith(
        'j1',
        false,
      );
      expect(row('kuba')).toHaveTextContent('Kuba3units3');
      expect(labelOf('kuba')).toBe('Kuba, 3 units, Beer x3');
      expect(styleOf('kuba', 'session-number-units').color).toBe(theme.icon);
      expect(styleOf('kuba', 'session-number-scale').opacity).toBeLessThan(1);
      // Yours is known, and an end stays one.
      expect(row('me')).toHaveTextContent('YouLive4units4');
      expect(row('jana')).toHaveTextContent(
        `Jana2unitsEnded at ${at(ENDED_AT)}2`,
      );
      expect(styleOf('jana', 'session-number-units').color).toBe(theme.text);
      expect(getRows()).toEqual(['me', 'kuba', 'jana']);
    });

    it('mutes it at once, and claims no time while a read is out', async () => {
      setAge(null);
      await open();
      expect(row('kuba')).toHaveTextContent('KubaLive3units3');
      expect(labelOf('kuba')).toBe('Kuba, Live, 3 units, Beer x3');
      expect(styleOf('kuba', 'session-number-units').color).toBe(theme.icon);
    });
  });

  it('is in Czech too', async () => {
    mockLocale = 'cs_cz';
    setEntries({
      ...TOGETHER,
      parts: [
        running('me', {entries: beers(5)}),
        part('kuba', {
          start_time: NOW - 3 * HOUR,
          end_time: ENDED_AT,
          entries: beers(3),
        }),
      ],
      others: [stranger('u1', 'Terka')],
    });
    await open();
    expect(row('me')).toHaveTextContent(/5jednotek/);
    expect(row('kuba')).toHaveTextContent(
      `Kuba3jednotkyKonec: ${at(ENDED_AT)}3`,
    );
    expect(screen.getByTestId('joined-page-others')).toHaveTextContent(
      /^Také u toho/,
    );
  });
});

describe('under the rows', () => {
  it('has who else was there, for somebody who was in it', async () => {
    setEntries({
      ...TOGETHER,
      others: [stranger('u1', 'Terka'), stranger('u2', 'Adam')],
    });
    await open();
    expect(screen.getByTestId('joined-page-others')).toHaveTextContent(
      'Also thereAdamTerka',
    );
    // They aren't among the rows with a session to open.
    expect(getRows()).toEqual(['me', 'kuba', 'jana']);
  });

  it("opens a friend's profile, and nobody else's", async () => {
    mockUserDataList = {
      ...mockUserDataList,
      me: {
        profile: {display_name: 'Me'},
        preferences: PREFERENCES,
        friends: {u1: true},
      },
    };
    setLink(linkOf(['me', 'u1', 'u2']));
    setEntries({
      ...TOGETHER,
      parts: [running('me')],
      others: [stranger('u1', 'Terka'), stranger('u2', 'Adam')],
    });
    await open();
    const friend = screen.getByTestId('joined-page-friend-u1');
    expect(friend.props.accessibilityLabel).toBe(
      "Terka, Live, Open Terka's profile",
    );
    fireEvent.press(friend);
    expect(Navigation.navigate).toHaveBeenLastCalledWith('profile/u1');
    expect(screen.queryByTestId('joined-page-friend-u2')).toBeNull();
  });

  it('says of them who is still out, those first', async () => {
    setLink(linkOf(['me', 'u1', 'u2'], {u2: NOW - HOUR}));
    setEntries({
      ...TOGETHER,
      parts: [part('me')],
      others: [
        stranger('u2', 'Adam'),
        stranger('u1', 'Terka'),
        // Not in the link this device has, so nothing is said of them.
        stranger('u3', 'Zuzka'),
      ],
    });
    await open();
    expect(screen.getByTestId('joined-page-others')).toHaveTextContent(
      `Also thereTerkaLiveAdamEnded at ${at(NOW - HOUR)}Zuzka`,
    );
    // Only the link says so, which nothing else on the page asks for.
    expect(mockOf('@hooks/useOpenJoinedSession')).toHaveBeenLastCalledWith(
      'j1',
    );
  });

  it('has neither that nor a way out for somebody who was not', async () => {
    setEntries({
      parts: [part('kuba'), part('jana')],
      others: [stranger('u1', 'Terka')],
      hasLoaded: true,
    });
    await open();
    expect(screen.queryByTestId('joined-page-others')).toBeNull();
    expect(screen.queryByTestId('joined-leave')).toBeNull();
  });

  it('asks once before you leave, and then goes back', async () => {
    await open();
    fireEvent.press(screen.getByTestId('joined-leave'));
    expect(leaveJoinedSession).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-yes'));
    });
    expect(leaveJoinedSession).toHaveBeenCalledWith('me-session');
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('goes back from nowhere else, when the answer took a while', async () => {
    let answer: (result: {kind: 'ok'}) => void = () => {};
    jest.mocked(leaveJoinedSession).mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    await open();
    fireEvent.press(screen.getByTestId('joined-leave'));
    fireEvent.press(screen.getByTestId('confirm-yes'));
    fireEvent.press(screen.getByTestId('confirm-yes'));
    // They've opened something else over the page by now.
    mockIsStillInFront = false;
    await act(async () => answer({kind: 'ok'}));
    expect(leaveJoinedSession).toHaveBeenCalledTimes(1);
    expect(Navigation.goBack).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-yes')).toBeNull();
  });

  it('stays, and says so, when leaving did not work', async () => {
    const {raiseAppError} = jest.requireMock<{raiseAppError: jest.Mock}>(
      '@libs/ErrorUtils',
    );
    jest.mocked(leaveJoinedSession).mockResolvedValue({kind: 'offline'});
    await open();
    fireEvent.press(screen.getByTestId('joined-leave'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-yes'));
    });
    expect(raiseAppError).toHaveBeenCalledTimes(1);
    expect(Navigation.goBack).not.toHaveBeenCalled();
    expect(getRows()).toHaveLength(3);
  });

  it('says that yours is the only one left, with nobody to leave', async () => {
    setEntries({...TOGETHER, parts: [part('me')]});
    await open();
    expect(getRows()).toEqual(['me']);
    expect(screen.getByTestId('joined-page-alone')).toBeTruthy();
    expect(screen.queryByTestId('joined-leave')).toBeNull();
  });

  it('still lets you leave people whose sessions you cannot see', async () => {
    setEntries({
      ...TOGETHER,
      parts: [part('me')],
      others: [stranger('u1', 'Terka')],
    });
    await open();
    expect(screen.queryByTestId('joined-page-alone')).toBeNull();
    expect(screen.getByTestId('joined-leave')).toBeTruthy();
  });
});

describe('with nothing to show', () => {
  beforeEach(() => setEntries(NOTHING));

  it('waits for the first read', async () => {
    jest.mocked(openJoinedEntries).mockReturnValue(new Promise(() => {}));
    await open();
    expect(screen.getByTestId('joined-page-loading')).toBeTruthy();
    expect(screen.getByTestId('title')).toHaveTextContent('Joined sessions');
  });

  it('says they are gone, even if the feed still has some of them', async () => {
    setRead('not_found');
    setEntries({parts: [part('kuba'), part('jana')]});
    await open();
    expect(screen.getByTestId('joined-page-gone')).toBeTruthy();
    expect(screen.queryAllByTestId(/^joined-page-part-/)).toHaveLength(0);
  });

  it('says the same once a read leaves none', async () => {
    setEntries({hasLoaded: true});
    await open();
    expect(screen.getByTestId('joined-page-gone')).toBeTruthy();
  });

  it('reads nothing offline and says why, and reads once it is back', async () => {
    setOffline(true);
    const {rerender} = await open();
    expect(screen.getByTestId('joined-page-offline')).toBeTruthy();
    expect(openJoinedEntries).not.toHaveBeenCalled();

    setOffline(false);
    rerender(React.cloneElement(page));
    await act(async () => {});
    expect(openJoinedEntries).toHaveBeenCalledTimes(1);
  });

  it('offers another try when it did not load', async () => {
    setRead('unknown');
    await open();
    expect(screen.getByTestId('joined-page-failed')).toBeTruthy();
    setRead('ok');
    setEntries(TOGETHER);
    await act(async () => {
      fireEvent.press(screen.getByTestId('joined-page-retry'));
    });
    expect(getRows()).toHaveLength(3);
  });

  it('shows what the device has when a read fails', async () => {
    setOffline(true);
    setEntries(TOGETHER);
    await open();
    expect(getRows()).toHaveLength(3);
  });
});

it('is not there with joined sessions off, and reads nothing', async () => {
  mockOf('@hooks/useJoinedSessionsEnabled').mockReturnValue(false);
  await open();
  expect(screen.getByTestId('not-found')).toBeTruthy();
  expect(openJoinedEntries).not.toHaveBeenCalled();
});
