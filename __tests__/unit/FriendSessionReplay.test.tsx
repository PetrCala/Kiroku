/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and the config's flag names are dictated elsewhere */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the feed and the friend's sessions directly, the way their reads deliver them */

/**
 * The session replay on a friend's session page (docs/session-replay.md, 1
 * and 3). What this pins down: the number block is empty while the page
 * arrives and plays once it has; a tap on the number plays it again; any
 * other touch or a scroll ends a play where it would have ended, and the same
 * touch never starts the next; on a photo a tap is the number's only where the
 * number lies; and with the flag off the page is the one it was.
 *
 * The play's clock is held at its start until a test lets it land.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import type * as Reanimated from 'react-native-reanimated';
import type {SessionNumberBlockProps} from '@components/SessionNumberBlock';
import type {SessionPhotoViewerProps} from '@components/SessionPhotoViewer';
import useFriendPreferences from '@hooks/useFriendPreferences';
import useFriendProfile from '@hooks/useFriendProfile';
import * as FeatureFlags from '@libs/FeatureFlags';
import FriendSessionSummary from '@screens/DrinkingSession/FriendSessionSummary';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, Preferences} from '@src/types/onyx';
import settleTurns from '../utils/settleTurns';

/** The plays the clock was started for, oldest first: each one's way to its end. */
const mockPlays: Array<() => void> = [];

jest.mock('react-native-reanimated', () => {
  const {useRef} = jest.requireActual<typeof React>('react');
  const reanimated = jest.requireActual<typeof Reanimated>(
    'react-native-reanimated/mock',
  );
  return {
    ...reanimated,
    // The library's mock hands out a new shared value on every render.
    useSharedValue: (initial: unknown) =>
      useRef(reanimated.useSharedValue(initial)).current,
    useReducedMotion: () => false,
    // The library's mock is at the end at once. This one stays at the start
    // until the test lets the play land.
    withTiming: (
      _toValue: number,
      _config: unknown,
      callback?: (finished?: boolean) => void,
    ) => {
      mockPlays.push(() => callback?.(true));
      return 0;
    },
  };
});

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

const WIDTH = 375;
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 375, windowHeight: 812}),
}));

jest.mock('@hooks/useFriendPreferences', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@hooks/useFriendProfile', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({}),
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

/** What the page was given to hear that it has arrived. */
const mockPage: {arrive?: () => void} = {};
jest.mock('@components/ScreenWrapper', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({
      children,
      testID,
      onEntryTransitionEnd,
    }: {
      children?: React.ReactNode;
      testID?: string;
      onEntryTransitionEnd?: () => void;
    }) => {
      mockPage.arrive = onEntryTransitionEnd;
      return <View testID={testID}>{children}</View>;
    },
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

jest.mock('@components/Section', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children,
}));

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
      <View style={style}>{children}</View>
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
  onPress?: (event: unknown) => void;
  testID?: string;
  children?: React.ReactNode;
};

jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<
      TouchableProps & {accessibilityRole?: string}
    >;
  };
  function StandIn({onPress, testID, children}: TouchableProps) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}>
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

const ME = 'me';
const OWNER = 'friend-1';
const SESSION_ID = 'session-1';
const HIDDEN = {includeHiddenElements: true};
/** The photo is 400 high on a screen 375 wide. */
const PHOTO_HEIGHT = 400;
const NUMBER_HEIGHT = 70;

const OWNER_PREFERENCES: Preferences = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 3, orange: 5},
  drinks_to_units: {
    small_beer: 0.5,
    beer: 1,
    cocktail: 1.5,
    other: 1,
    strong_shot: 1,
    weak_shot: 0.5,
    wine: 1,
  },
};

/** Three beers: three blocks, so there is a night to play. */
const SESSION: DrinkingSession = {
  start_time: Date.UTC(2026, 11, 10, 19),
  end_time: Date.UTC(2026, 11, 10, 22),
  type: CONST.SESSION.TYPES.LIVE,
  name: 'Advent market',
  drinks: {
    [Date.UTC(2026, 11, 10, 20)]: {beer: 3},
  },
};

async function setFlag(isOn: boolean) {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {
        app_settings: {},
        maintenance: {maintenance_mode: false},
        feature_flags: {SESSION_REPLAY: isOn},
      },
    });
  });
  await settleTurns(3);
}

async function seedSession(session: DrinkingSession = SESSION) {
  await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
    [OWNER]: {[SESSION_ID]: session},
  });
}

async function seedSessionWithPhotos() {
  await Onyx.set(ONYXKEYS.SESSION_FEED, {
    items: {
      [`${OWNER}_${SESSION_ID}`]: {
        owner_uid: OWNER,
        session_id: SESSION_ID,
        session: {
          ...SESSION,
          photos: {
            p1: {
              path: 'p/one.jpg',
              w: 800,
              h: 600,
              added_at: 1,
              url: 'https://signed/one',
              expires_at: Date.now() + 600_000,
            },
          },
        },
      },
    },
  });
}

async function renderPage() {
  render(<FriendSessionSummary sessionId={SESSION_ID} ownerID={OWNER} />);
  await settleTurns();
}

/** The navigator says the page is in. */
async function arrive() {
  act(() => mockPage.arrive?.());
  await settleTurns(3);
}

/** Lets the running play reach its end, as its clock would. */
async function land() {
  await act(async () => {
    mockPlays.at(-1)?.();
    await Promise.resolve();
  });
}

/** What the number block is driven by: `undefined` at rest. */
const drive = () => mockNumberBlock.mock.calls.at(-1)?.[0].replay;

/** A touch that begins somewhere on the page, as the page sees it first. */
function touchPage() {
  let wantsTheTouch: unknown;
  act(() => {
    wantsTheTouch = (
      screen.getByTestId('friend-session-page').props as {
        onStartShouldSetResponderCapture: () => boolean;
      }
    ).onStartShouldSetResponderCapture();
  });
  return wantsTheTouch;
}

beforeAll(() => Onyx.init({keys: ONYXKEYS}));

beforeEach(async () => {
  jest.clearAllMocks();
  mockPlays.length = 0;
  mockPage.arrive = undefined;
  await Onyx.clear();
  jest.mocked(useFriendPreferences).mockReturnValue({
    preferences: OWNER_PREFERENCES,
    isLoading: false,
    readStatus: 'answered',
    retry: jest.fn(),
  });
  jest.mocked(useFriendProfile).mockReturnValue({
    userData: {profile: {display_name: 'Marek', photo_url: ''}},
    isLoading: false,
  } as ReturnType<typeof useFriendProfile>);
  act(() => FeatureFlags.setAccountID(ME));
  await setFlag(true);
});

afterEach(() => {
  act(() => FeatureFlags.setAccountID(null));
});

describe('a page without a photo', () => {
  beforeEach(() => seedSession());

  it('arrives with the block empty, then plays the night once', async () => {
    await renderPage();

    // Held at the start of the clock while the page slides in.
    expect(drive()?.time.get()).toBe(0);
    expect(drive()?.timeline.steps).toHaveLength(3);
    expect(mockPlays).toHaveLength(0);

    await arrive();

    expect(mockPlays).toHaveLength(1);
    expect(drive()?.timeline.duration).toBe(640);

    await land();

    expect(drive()).toBeUndefined();
    expect(mockPlays).toHaveLength(1);
  });

  it('plays again on a tap on the number', async () => {
    await renderPage();
    await arrive();
    await land();

    fireEvent.press(screen.getByTestId('friend-session-replay', HIDDEN));
    await settleTurns(3);

    expect(mockPlays).toHaveLength(2);
    expect(drive()?.time.get()).toBe(0);
  });

  it('ends a play where it would have ended on any touch, and takes none', async () => {
    await renderPage();
    await arrive();
    const time = drive()?.time;

    expect(touchPage()).toBe(false);

    expect(drive()).toBeUndefined();
    expect(time?.get()).toBe(640);
  });

  it('does not start the next play with the touch that ended one', async () => {
    await renderPage();
    await arrive();

    // A tap on the number during a play: the page sees it first.
    touchPage();
    fireEvent.press(screen.getByTestId('friend-session-replay', HIDDEN));
    await settleTurns(3);

    expect(drive()).toBeUndefined();
    expect(mockPlays).toHaveLength(1);

    // The next tap is a new touch.
    touchPage();
    fireEvent.press(screen.getByTestId('friend-session-replay', HIDDEN));
    await settleTurns(3);

    expect(mockPlays).toHaveLength(2);
  });

  it('ends a play on a scroll, and hears no scroll at rest', async () => {
    await renderPage();
    await arrive();
    const scroll = () =>
      screen.getByTestId('friend-session-scroll').props as {
        onScroll?: () => void;
      };
    expect(scroll().onScroll).toBeDefined();

    fireEvent.scroll(screen.getByTestId('friend-session-scroll'), {
      nativeEvent: {contentOffset: {y: 12}},
    });

    expect(drive()).toBeUndefined();
    expect(scroll().onScroll).toBeUndefined();
  });

  it('opens settled the second time', async () => {
    await renderPage();
    await arrive();
    await land();
    screen.unmount();
    mockNumberBlock.mockClear();

    await renderPage();
    await arrive();

    expect(mockNumberBlock).toHaveBeenCalled();
    expect(
      mockNumberBlock.mock.calls.every(([props]) => props.replay === undefined),
    ).toBe(true);
    expect(mockPlays).toHaveLength(1);
    // And still plays on a tap.
    expect(screen.getByTestId('friend-session-replay', HIDDEN)).toBeTruthy();
  });

  it('is the page it was with the flag off', async () => {
    await setFlag(false);

    await renderPage();
    await arrive();

    expect(
      mockNumberBlock.mock.calls.every(([props]) => props.replay === undefined),
    ).toBe(true);
    expect(mockPlays).toHaveLength(0);
    expect(screen.queryByTestId('friend-session-replay', HIDDEN)).toBeNull();
    expect(touchPage()).toBe(false);
  });

  it('offers no tap on a night of one block', async () => {
    await seedSession({
      ...SESSION,
      drinks: {[Date.UTC(2026, 11, 10, 20)]: {beer: 1}},
    });

    await renderPage();
    await arrive();

    expect(drive()).toBeUndefined();
    expect(mockPlays).toHaveLength(0);
    expect(screen.queryByTestId('friend-session-replay', HIDDEN)).toBeNull();
  });
});

describe('a page with a photo', () => {
  beforeEach(() => seedSessionWithPhotos());

  /** The number and the scale are laid out along the photo's bottom. */
  function layOutNumber() {
    fireEvent(
      screen.getByTestId('friend-session-photo-number', HIDDEN),
      'layout',
      {
        nativeEvent: {
          layout: {x: 0, y: 0, width: WIDTH, height: NUMBER_HEIGHT},
        },
      },
    );
  }

  const tapPhotoAt = (locationY: number) =>
    fireEvent.press(screen.getByTestId('friend-session-photo-0'), {
      nativeEvent: {locationY},
    });

  it('plays the night on the number over the photo', async () => {
    await renderPage();

    expect(mockNumberBlock).toHaveBeenLastCalledWith(
      expect.objectContaining({isOnPhoto: true}),
    );
    expect(drive()?.time.get()).toBe(0);

    await arrive();
    expect(mockPlays).toHaveLength(1);

    await land();
    expect(drive()).toBeUndefined();
  });

  it('plays again on a tap where the number lies, without opening the photo', async () => {
    await renderPage();
    await arrive();
    await land();
    layOutNumber();

    tapPhotoAt(PHOTO_HEIGHT - NUMBER_HEIGHT + 1);
    await settleTurns(3);

    expect(mockPlays).toHaveLength(2);
    expect(mockViewer).not.toHaveBeenCalled();
  });

  it('opens the photo on a tap above the number', async () => {
    await renderPage();
    await arrive();
    await land();
    layOutNumber();

    tapPhotoAt(PHOTO_HEIGHT - NUMBER_HEIGHT - 1);
    await settleTurns(3);

    expect(mockPlays).toHaveLength(1);
    expect(mockViewer.mock.calls.at(-1)?.[0].initialIndex).toBe(0);
  });

  it('opens the photo on a press that has no place, as a key press', async () => {
    await renderPage();
    await arrive();
    await land();
    layOutNumber();

    fireEvent.press(screen.getByTestId('friend-session-photo-0'));
    await settleTurns(3);

    expect(mockViewer.mock.calls.at(-1)?.[0].initialIndex).toBe(0);
  });

  it('opens the photo wherever the tap lands with the flag off', async () => {
    await setFlag(false);
    await renderPage();
    await arrive();
    layOutNumber();

    tapPhotoAt(PHOTO_HEIGHT - 1);
    await settleTurns(3);

    expect(mockPlays).toHaveLength(0);
    expect(mockViewer.mock.calls.at(-1)?.[0].initialIndex).toBe(0);
  });
});
