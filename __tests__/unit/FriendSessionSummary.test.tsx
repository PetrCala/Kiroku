/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the feed and the friend's sessions directly, the way their reads deliver them */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only reads of the final Onyx state */
/* eslint-disable rulesdir/no-api-in-views -- the API layer is mocked to give the page each server answer */

/**
 * A friend's session page (docs/session-feed.md, 3 and 8.7). What this pins
 * down: it finds the session in the feed and in the friend's calendar, asks the
 * server for that one session every time, and draws the server's copy only
 * when neither has it, without putting it in the calendar; when the server
 * says the session can't be seen, no copy on the device shows; with no answer
 * (offline, a failed or malformed read) a copy on the device does; the units and
 * the colour are the owner's, never the viewer's; a note in the record never
 * reaches the screen; nothing on it edits the session; its photos open in the
 * viewer as the friend's; reporting names the session; and a session nobody
 * can find says so instead of drawing zeros.
 */
import React from 'react';
import {fireEvent, render, screen, within} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import type {ViewStyle} from 'react-native';
import Onyx from 'react-native-onyx';
import type {SessionNumberBlockProps} from '@components/SessionNumberBlock';
import type {SessionPhotoViewerProps} from '@components/SessionPhotoViewer';
import useFriendPreferences from '@hooks/useFriendPreferences';
import useFriendProfile from '@hooks/useFriendProfile';
import * as API from '@libs/API';
import {READ_COMMANDS} from '@libs/API/types';
import Navigation from '@libs/Navigation/Navigation';
import FriendSessionSummary from '@screens/DrinkingSession/FriendSessionSummary';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, Preferences} from '@src/types/onyx';
import settleTurns from '../utils/settleTurns';

jest.mock('@libs/API', () => ({
  __esModule: true,
  makeRequestWithSideEffects: jest.fn(() => Promise.resolve()),
  read: jest.fn(),
  write: jest.fn(),
}));

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === 'string' && key.startsWith('Symbol') ? undefined : {},
      },
    ),
}));

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({}),
}));

jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getColorWithOpacity: () => '#000000',
    getBackgroundColorWithOpacityStyle: () => ({}),
    getBackgroundColorStyle: () => ({}),
    getWidthAndHeightStyle: () => ({}),
    getCircleStyle: () => ({}),
    getHeight: () => ({}),
    getTop: () => ({}),
  }),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

jest.mock('@hooks/useFriendPreferences', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@hooks/useFriendProfile', () => ({
  __esModule: true,
  default: jest.fn(),
}));

/** The viewer's own preferences, which must never be the ones used. */
const VIEWER_PREFERENCES: Partial<Preferences> = {
  drinks_to_units: {
    small_beer: 1,
    beer: 1,
    cocktail: 1,
    other: 1,
    strong_shot: 1,
    weak_shot: 1,
    wine: 1,
  },
  units_to_colors: {yellow: 1, orange: 2},
  session_color_palette: {
    green: '#00FF00',
    yellow: '#FFFF00',
    orange: '#FF8800',
    red: '#FF0000',
    black: '#000000',
  },
};

jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => VIEWER_PREFERENCES,
}));

jest.mock('@components/SessionPhotoGallery/useSessionPhotoUrls', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    photos: {},
    isLoading: false,
    hasError: false,
    refresh: jest.fn(),
  })),
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<Record<string, unknown>>('@react-navigation/native'),
  useIsFocused: () => true,
}));

jest.mock('@components/ScreenWrapper', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({
      children,
      testID,
    }: {
      children?: React.ReactNode;
      testID?: string;
    }) => <View testID={testID}>{children}</View>,
  };
});

jest.mock('@components/HeaderWithBackButton', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {
    __esModule: true,
    default: () => <View testID="header-with-back-button" />,
  };
});

jest.mock('@components/Section', () => {
  const {Text, View} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
    View: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      title,
      children,
    }: {
      title?: string;
      children?: React.ReactNode;
    }) => (
      <View>
        <Text>{title}</Text>
        {children}
      </View>
    ),
  };
});

jest.mock('@components/CustomStatusBarAndBackground', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@components/ThemeProvider', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children,
}));

jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('expo-image', () => ({Image: () => null}));
jest.mock('react-native-linear-gradient', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({style, children}: {style: unknown; children?: unknown}) => (
      <View testID="gradient" style={style}>
        {children}
      </View>
    ),
  };
});

const mockNumberBlock = jest.fn((props: SessionNumberBlockProps) =>
  props.numbers ? null : null,
);
jest.mock('@components/SessionNumberBlock', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  return {
    __esModule: true,
    default: (props: SessionNumberBlockProps) => (
      <View testID="session-number-block">{mockNumberBlock(props)}</View>
    ),
  };
});

const mockViewer = jest.fn((props: SessionPhotoViewerProps) =>
  props.photos ? null : null,
);
jest.mock('@components/SessionPhotoViewer', () => ({
  __esModule: true,
  default: (props: SessionPhotoViewerProps) => mockViewer(props),
}));

type TouchableProps = {
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  children?: React.ReactNode;
};

jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<
      TouchableProps & {accessibilityRole?: string}
    >;
  };
  function StandIn({
    onPress,
    testID,
    accessibilityLabel,
    children,
  }: TouchableProps) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </TouchableOpacity>
    );
  }
  return {
    __esModule: true,
    PressableWithFeedback: StandIn,
    PressableWithoutFeedback: StandIn,
  };
});

const OWNER = 'friend-1';
const SESSION_ID = 'session-1';
const NOTE = 'Secret note that only the owner reads';

/** The owner's own factors and palette: beer counts 2 units for them. */
const OWNER_PREFERENCES: Preferences = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 3, orange: 5},
  drinks_to_units: {
    small_beer: 0.5,
    beer: 2,
    cocktail: 1.5,
    other: 1,
    strong_shot: 1,
    weak_shot: 0.5,
    wine: 1,
  },
  session_color_palette: {
    green: '#11AA11',
    yellow: '#AAAA11',
    orange: '#AA6611',
    red: '#AB1111',
    black: '#101010',
  },
};

const SESSION: DrinkingSession = {
  start_time: Date.UTC(2026, 11, 10, 19),
  end_time: Date.UTC(2026, 11, 10, 22),
  type: CONST.SESSION.TYPES.LIVE,
  name: 'Advent market',
  caption: 'Mulled wine by the tree',
  note: NOTE,
  drinks: {
    [Date.UTC(2026, 11, 10, 20)]: {beer: 3},
  },
};

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedPreferences = jest.mocked(useFriendPreferences);
const mockedProfile = jest.mocked(useFriendProfile);
const mockedNavigation = jest.mocked(Navigation);

async function renderPage() {
  render(<FriendSessionSummary sessionId={SESSION_ID} ownerID={OWNER} />);
  await settleTurns();
}

function lastNumbers() {
  const calls = mockNumberBlock.mock.calls;
  return calls[calls.length - 1]?.[0].numbers;
}

beforeAll(() => Onyx.init({keys: ONYXKEYS}));

beforeEach(async () => {
  jest.clearAllMocks();
  await Onyx.clear();
  mockedPreferences.mockReturnValue({
    preferences: OWNER_PREFERENCES,
    isLoading: false,
    readStatus: 'answered',
    retry: jest.fn(),
  });
  mockedProfile.mockReturnValue({
    userData: {profile: {display_name: 'Marek', photo_url: ''}},
    isLoading: false,
  } as ReturnType<typeof useFriendProfile>);
  // No answer unless a test gives one: what an offline or failed read gets.
  mockedRequest.mockResolvedValue(undefined);
});

/** What the device holds of everyone's sessions. */
function readCachedSessions() {
  return new Promise(resolve => {
    const connection = Onyx.connect({
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

/** The server says the session can't be seen, and drops the calendar's copy. */
function refuseSession() {
  mockedRequest.mockImplementation(async () => {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [OWNER]: {[SESSION_ID]: null},
    });
    return {jsonCode: 200, onyxData: [], session: null};
  });
}

describe("from the friend's calendar", () => {
  beforeEach(async () => {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [OWNER]: {[SESSION_ID]: SESSION},
    });
  });

  it("counts units and picks the colour by the owner's preferences", async () => {
    await renderPage();

    const numbers = lastNumbers();
    // Three beers at the owner's 2 units, where the viewer would count 3.
    expect(numbers?.units).toBe(6);
    // Past the owner's orange at 5, in the owner's own red.
    expect(numbers?.unitsColor).toBe('#AB1111');
    expect(mockedPreferences).toHaveBeenCalledWith(OWNER);
  });

  it('never shows the note, even when the record holds one', async () => {
    await renderPage();

    expect(screen.queryByText(NOTE)).toBeNull();
    expect(
      screen.getByTestId('friend-session-owner-row').props.accessibilityLabel,
    ).not.toContain(NOTE);
    expect(screen.getByTestId('friend-session-caption')).toBeTruthy();
  });

  it('has nothing that edits the session', async () => {
    await renderPage();

    expect(screen.queryByTestId('summary-edit-session')).toBeNull();
    expect(screen.queryByText('liveSessionScreen.private')).toBeNull();
    expect(screen.queryByText('common.timezone')).toBeNull();
    expect(screen.queryByText('common.note')).toBeNull();
  });

  it('asks the server for this one session', async () => {
    await renderPage();

    expect(mockedRequest).toHaveBeenCalledTimes(1);
    expect(mockedRequest).toHaveBeenCalledWith(
      READ_COMMANDS.OPEN_FRIEND_SESSION,
      {userID: OWNER, sessionId: SESSION_ID},
      {},
      CONST.API_REQUEST_TYPE.READ,
    );
  });

  it('still shows its copy when the read has no answer, offline or malformed', async () => {
    await renderPage();

    expect(screen.queryByTestId('friend-session-unavailable')).toBeNull();
    expect(lastNumbers()?.units).toBe(6);
  });

  it('drops its copy and says so when the server says it cannot be seen', async () => {
    refuseSession();

    await renderPage();

    expect(screen.getByTestId('friend-session-unavailable')).toBeTruthy();
    const cached = await readCachedSessions();
    expect(cached).not.toHaveProperty([OWNER, SESSION_ID]);
  });

  it('lists the drinks and draws the number without a photo', async () => {
    await renderPage();

    expect(screen.getByTestId('friend-session-drink-beer')).toBeTruthy();
    expect(screen.getByTestId('header-with-back-button')).toBeTruthy();
    expect(screen.queryByTestId('friend-session-photos')).toBeNull();
    expect(mockNumberBlock.mock.calls.at(-1)?.[0].isOnPhoto).toBeFalsy();
  });

  it("opens the friend's profile from the line that says whose it is", async () => {
    await renderPage();

    const row = screen.getByTestId('friend-session-owner-row');
    // What the page has no other words for, and then what a tap does.
    expect(row.props.accessibilityLabel).toMatch(
      /, Advent market, .*, 6 sessionNumbers\.units.*, homeScreen\.feed\.menu\.openProfile:.*$/,
    );
    fireEvent.press(row);

    expect(mockedNavigation.navigate).toHaveBeenCalledTimes(1);
    expect(mockedNavigation.navigate).toHaveBeenCalledWith(`profile/${OWNER}`);
  });

  it('reports the session, not just the person', async () => {
    await renderPage();

    fireEvent.press(screen.getByTestId('friend-session-report'));

    expect(mockedNavigation.navigate).toHaveBeenCalledWith(
      `profile/${OWNER}/report?sessionId=${SESSION_ID}`,
    );
  });
});

describe('from the feed', () => {
  beforeEach(async () => {
    const {note, ...feedSession} = SESSION;
    expect(note).toBe(NOTE);
    await Onyx.set(ONYXKEYS.SESSION_FEED, {
      items: {
        [`${OWNER}_${SESSION_ID}`]: {
          owner_uid: OWNER,
          session_id: SESSION_ID,
          session: {
            ...feedSession,
            photos: {
              p1: {
                path: 'p/one.jpg',
                w: 800,
                h: 600,
                added_at: 1,
                url: 'https://signed/one',
                expires_at: Date.now() + 600_000,
              },
              p2: {
                path: 'p/two.jpg',
                w: 600,
                h: 800,
                added_at: 2,
                url: 'https://signed/two',
                expires_at: Date.now() + 600_000,
              },
            },
          },
        },
      },
    });
  });

  it('puts the number on the photo and opens the viewer as the friend', async () => {
    await renderPage();

    expect(screen.getByTestId('friend-session-photos')).toBeTruthy();
    expect(screen.queryByTestId('header-with-back-button')).toBeNull();
    expect(mockNumberBlock).toHaveBeenLastCalledWith(
      expect.objectContaining({isOnPhoto: true}),
    );

    fireEvent.press(screen.getByTestId('friend-session-photo-1'));

    const viewerProps = mockViewer.mock.calls.at(-1)?.[0];
    expect(viewerProps?.ownerID).toBe(OWNER);
    expect(viewerProps?.initialIndex).toBe(1);
    expect(viewerProps?.numbers.units).toBe(6);
    expect(viewerProps?.photos.map(photo => photo.url)).toEqual([
      'https://signed/one',
      'https://signed/two',
    ]);
  });

  it('has the dots over the number, as on the card', async () => {
    await renderPage();

    const hidden = {includeHiddenElements: true};
    const dots = within(
      screen.getByTestId('friend-session-photo-dots', hidden),
    );
    expect(
      dots.getAllByTestId('session-photo-dot-current', hidden),
    ).toHaveLength(1);
    expect(dots.getAllByTestId('session-photo-dot', hidden)).toHaveLength(1);
  });

  // On iOS a gradient's padding moves its children down twice, and the number
  // ended up below the photo. Jest lays nothing out, so this holds the gradient
  // to what's safe there: no padding, and the number beside it, not inside.
  it('lays the number over the gradient, not inside it', async () => {
    await renderPage();

    // The number is hidden from screen readers: the page's label says it.
    const hidden = {includeHiddenElements: true};
    const photos = within(screen.getByTestId('friend-session-photos'));
    const gradient = photos.getByTestId('gradient', hidden);

    expect(photos.getByTestId('session-number-block', hidden)).toBeTruthy();
    expect(
      within(gradient).queryByTestId('session-number-block', hidden),
    ).toBeNull();
    expect(StyleSheet.flatten(gradient.props.style as ViewStyle)).toEqual(
      StyleSheet.flatten(StyleSheet.absoluteFill),
    );
  });

  it('says it is not available when the server says so, though the feed has it', async () => {
    refuseSession();

    await renderPage();

    expect(screen.getByTestId('friend-session-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('friend-session-photos')).toBeNull();
  });
});

describe('when neither source has it', () => {
  it('waits for the server', async () => {
    mockedRequest.mockReturnValue(new Promise(() => {}));

    await renderPage();

    expect(screen.queryByTestId('friend-session-unavailable')).toBeNull();
    expect(mockNumberBlock).not.toHaveBeenCalled();
  });

  it("draws the server's copy without putting it in the calendar", async () => {
    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      onyxData: [],
      session: SESSION,
    });

    await renderPage();

    expect(lastNumbers()?.units).toBe(6);
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(
      screen.getByTestId('friend-session-owner-row').props.accessibilityLabel,
    ).not.toContain(NOTE);
    const cached = await readCachedSessions();
    expect(cached ?? {}).not.toHaveProperty([OWNER]);
  });

  it('says it is not available when the server says it cannot be seen', async () => {
    refuseSession();

    await renderPage();

    expect(screen.getByTestId('friend-session-unavailable')).toBeTruthy();
    expect(mockNumberBlock).not.toHaveBeenCalled();
  });

  it('says it is not available once the read had no answer', async () => {
    await renderPage();

    expect(screen.getByTestId('friend-session-unavailable')).toBeTruthy();
    expect(mockNumberBlock).not.toHaveBeenCalled();
  });

  it('draws nothing without the owner preferences', async () => {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [OWNER]: {[SESSION_ID]: SESSION},
    });
    mockedPreferences.mockReturnValue({
      preferences: undefined,
      isLoading: false,
      readStatus: 'answered',
      retry: jest.fn(),
    });

    await renderPage();

    expect(screen.getByTestId('friend-session-unavailable')).toBeTruthy();
    expect(mockNumberBlock).not.toHaveBeenCalled();
  });

  it("waits for the owner's name before it draws the page", async () => {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [OWNER]: {[SESSION_ID]: SESSION},
    });
    mockedProfile.mockReturnValue({userData: undefined, isLoading: true});

    await renderPage();

    expect(screen.queryByTestId('friend-session-owner')).toBeNull();
    expect(screen.queryByTestId('friend-session-unavailable')).toBeNull();
    expect(mockNumberBlock).not.toHaveBeenCalled();
  });
});
