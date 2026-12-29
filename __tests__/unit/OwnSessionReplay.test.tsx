/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and the config's flag names are dictated elsewhere */

/**
 * The session replay on the user's own session page (docs/session-replay.md,
 * 1 and 4.6). What this pins down: with the replay off the page is the one it
 * was, row of three stats and all; with it on, the number and the scale stand
 * where the stats stood, or lie on the photo when the session has one, and
 * everything for managing the session is still there; the night plays on them
 * by the rules of a friend's page (once the page is in, once for each session,
 * again on a tap on the number, over on any other touch or a drag); the top
 * comes with the flag and not with the switch; another session is another
 * page; and the page asks for its photos' urls once, for the top and for the
 * photo section together.
 *
 * The play's clock is held at its start until a test lets it land.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import type {StackScreenProps} from '@react-navigation/stack';
import Onyx from 'react-native-onyx';
import type * as Reanimated from 'react-native-reanimated';
import type {SessionNightLineProps} from '@components/SessionNight/SessionNightLine';
import type {SessionNumberBlockProps} from '@components/SessionNumberBlock';
import useSessionPhotoUrls from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {SessionPhotoUrls} from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {SessionPhotoViewerProps} from '@components/SessionPhotoViewer';
import * as FeatureFlags from '@libs/FeatureFlags';
import type GetPressLocationY from '@libs/getPressLocationY/types';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import SessionSummaryScreen from '@screens/DrinkingSession/SessionSummaryScreen';
import {setSessionReplayAutoplay} from '@userActions/SessionReplay';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import SCREENS from '@src/SCREENS';
import type {
  DrinkingSession,
  Preferences,
  SessionPhotos,
  SignedSessionPhotos,
} from '@src/types/onyx';
import settleTurns from '../utils/settleTurns';
import {at, PUB_QUIZ, timedSession} from '../utils/timedNights';

/** The plays the clock was started for, oldest first: each one's way to its end. */
const mockPlays: Array<() => void> = [];
// Whether the device asks for reduced motion.
const mockMotion = {isReduced: false};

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
    useReducedMotion: () => mockMotion.isReduced,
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

// Every style is both a style and a style function, as the page uses both.
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === 'string' && key.startsWith('Symbol')
            ? undefined
            : () => ({}),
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
    getDerivedSwatchBorderStyle: () => ({}),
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
  default: () => ({top: 47, bottom: 0, left: 0, right: 0}),
}));

const WIDTH = 375;
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 375, windowHeight: 812}),
}));

jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({isSmallScreenWidth: true}),
}));

let mockPreferences: Preferences | undefined;
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));

jest.mock('@hooks/useOwnDayStartHour', () => ({
  __esModule: true,
  default: () => 0,
}));

let mockSessions: Record<string, DrinkingSession> | undefined;
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));

jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));

jest.mock('@hooks/useDrinkProfile', () => ({
  __esModule: true,
  default: () => ({}),
}));

jest.mock('@libs/DrinkRanking', () => ({rankDrinkKeys: () => []}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@userActions/TipJarPrompt', () => ({armMoment: jest.fn()}));
jest.mock('@userActions/Plus', () => ({armMoment: jest.fn()}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));

jest.mock('@components/SessionPhotoGallery/useSessionPhotoUrls', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    navigate: jest.fn(),
    dismissModal: jest.fn(),
    popModalFlow: jest.fn(),
    getModalFlowBeneath: jest.fn(),
  },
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

// The header with whatever the page puts on its right: edit and the menu.
jest.mock('@components/HeaderWithBackButton', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({customRightButton}: {customRightButton?: React.ReactNode}) => (
      <View testID="header-with-back-button">{customRightButton}</View>
    ),
  };
});

jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));

jest.mock('@components/Button', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({text}: {text: string}) => <View testID={`button-${text}`} />,
  };
});

jest.mock('@components/SessionMenu', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View testID="session-menu" />};
});

jest.mock('@components/MenuItem', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@components/MenuItemGroup', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));

jest.mock('@components/Section', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));

type GalleryProps = {
  photos?: SessionPhotos;
  photoUrls?: SessionPhotoUrls;
  canChangePhotos?: boolean;
};
const mockGallery = jest.fn((props: GalleryProps) =>
  props.photos ? null : null,
);
jest.mock('@components/SessionPhotoGallery', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  return {
    __esModule: true,
    default: (props: GalleryProps) => (
      <View testID="photo-gallery">{mockGallery(props)}</View>
    ),
  };
});

jest.mock('@components/SharedSession/SharedSessionPeople', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@components/JoinedSession/SessionCompanions', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@components/DrinkingSessionWindow/SessionOpRejectionToast', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@components/Switch', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
type ImageProps = {source: {uri: string}; onError?: () => void};
jest.mock('expo-image', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    // The one image on the page: the photo section and the viewer are mocked.
    Image: ({source, onError}: ImageProps) => (
      <View testID="top-image" source={source} onError={onError} />
    ),
  };
});

// A phone, and for the tests that say so a browser. The platform is asked for
// while modules load, before anything in this file is set, so the mock keeps
// its own state and hands it out.
jest.mock('@libs/getPlatform', () => {
  const state = {isBrowser: false};
  return {
    __esModule: true,
    default: () => (state.isBrowser ? 'Web' : 'iOS'),
    mockPlatformState: state,
  };
});
const mockPlatform = (
  jest.requireMock('@libs/getPlatform') as unknown as {
    mockPlatformState: {isBrowser: boolean};
  }
).mockPlatformState;

// Where a press landed, the phones' way. By its full name, or the browsers'
// one would be taken.
jest.mock('@libs/getPressLocationY', () => ({
  __esModule: true,
  default: jest.requireActual<{default: GetPressLocationY}>(
    '@libs/getPressLocationY/index.native.ts',
  ).default,
}));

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

// The line has its own tests: here it's what the page hands it.
const mockNightLine = jest.fn((props: SessionNightLineProps) =>
  props.night ? null : null,
);
jest.mock('@components/SessionNight/SessionNightLine', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  return {
    __esModule: true,
    default: (props: SessionNightLineProps) => (
      <View testID="session-night-line">{mockNightLine(props)}</View>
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
const SESSION_ID = 's1';
const HIDDEN = {includeHiddenElements: true};
/** The photo is 400 high on a screen 375 wide. */
const PHOTO_HEIGHT = 400;
const NUMBER_HEIGHT = 70;

const PREFERENCES = {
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
} as Preferences;

/** Three beers over three hours: three blocks, so there is a night to play. */
const SESSION: DrinkingSession = {
  start_time: Date.UTC(2026, 11, 10, 19),
  end_time: Date.UTC(2026, 11, 10, 22),
  type: CONST.SESSION.TYPES.LIVE,
  name: 'Advent market',
  drinks: {
    [Date.UTC(2026, 11, 10, 20)]: {beer: 3},
  },
};

const PHOTO_ONE = {
  path: 'p/one.jpg',
  w: 800,
  h: 600,
  added_at: 1,
  added_by: ME,
};
const PHOTO_TWO = {
  path: 'p/two.jpg',
  w: 800,
  h: 600,
  added_at: 2,
  added_by: ME,
};

/** Listed newest first: the page shows them oldest first. */
const PHOTOS: SessionPhotos = {p2: PHOTO_TWO, p1: PHOTO_ONE};

const SIGNED: SignedSessionPhotos = {
  p1: {...PHOTO_ONE, url: 'https://signed/one', expires_at: 2e12},
  p2: {...PHOTO_TWO, url: 'https://signed/two', expires_at: 2e12},
};

const mockedUseUrls = jest.mocked(useSessionPhotoUrls);
const refreshUrls = jest.fn();

/** The urls of a session's photos as the page's one fetch answers them. */
const FETCHED: SessionPhotoUrls = {
  photos: SIGNED,
  isLoading: false,
  hasError: false,
  refresh: refreshUrls,
};

/** What the hook says while it has no session to ask for, or no photos. */
const NOT_FETCHED: SessionPhotoUrls = {
  photos: {},
  isLoading: false,
  hasError: false,
  refresh: refreshUrls,
};

type Flags = Partial<Record<keyof typeof CONST.FEATURES, boolean>>;

async function setFlags(flags: Flags) {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {
        app_settings: {},
        maintenance: {maintenance_mode: false},
        feature_flags: flags,
      },
    });
  });
  await settleTurns(3);
}

type Props = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.SUMMARY
>;

function screenFor(sessionId: string) {
  const route = {
    key: 'summary',
    name: SCREENS.DRINKING_SESSION.SUMMARY,
    params: {sessionId},
  } as Props['route'];
  return (
    <SessionSummaryScreen
      route={route}
      navigation={{} as Props['navigation']}
    />
  );
}

/** Opens the user's own page, and hands back a way to give the screen another session. */
async function renderPage(sessionId = SESSION_ID) {
  const view = render(screenFor(sessionId));
  await settleTurns();
  return async (next: string) => {
    view.rerender(screenFor(next));
    await settleTurns();
  };
}

/** How many timers of the length a page waits for its arrival were started. */
function startedArrivalWaits(
  timers: jest.SpyInstance<unknown, Parameters<typeof setTimeout>>,
): number {
  return timers.mock.calls.filter(
    ([, delay]) => delay === CONST.SCREEN_TRANSITION_END_TIMEOUT,
  ).length;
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

/** What the number block is driven by: `undefined` when it never played. */
const drive = () => mockNumberBlock.mock.calls.at(-1)?.[0].replay;

/** Where the clock of a block at rest stands: past the end of any play. */
const REST = CONST.SESSION_REPLAY.PLAY_MAX;

/** The block keeps its drive and rests: its clock stands at the end. */
function expectAtRest() {
  expect(drive()?.time.get()).toBe(REST);
}

/** What the page does with a touch before anything else on it sees it. */
const pageTouchHandler = () =>
  (
    screen.getByTestId('own-session-page').props as {
      onStartShouldSetResponderCapture?: () => boolean;
    }
  ).onStartShouldSetResponderCapture;

/** A touch that begins somewhere on the page, as the page sees it first. */
function touchPage() {
  let wantsTheTouch: unknown;
  act(() => {
    wantsTheTouch = pageTouchHandler()?.();
  });
  return wantsTheTouch;
}

const scrollProps = () =>
  screen.getByTestId('own-session-scroll').props as {
    onScroll?: () => void;
    onScrollBeginDrag?: () => void;
    scrollEventThrottle?: number;
  };

/** A finger starts to drag the page. */
const dragPage = () =>
  fireEvent(screen.getByTestId('own-session-scroll'), 'scrollBeginDrag');

/** The page scrolls with no finger on it, as under a mouse wheel. */
const scrollPage = () =>
  fireEvent.scroll(screen.getByTestId('own-session-scroll'), {
    nativeEvent: {contentOffset: {y: 12}},
  });

const tapNumber = async () => {
  fireEvent.press(screen.getByTestId('own-session-replay', HIDDEN));
  await settleTurns(3);
};

/** The number and the scale are laid out along the photo's bottom. */
function layOutNumber() {
  fireEvent(screen.getByTestId('own-session-photo-number', HIDDEN), 'layout', {
    nativeEvent: {
      layout: {x: 0, y: 0, width: WIDTH, height: NUMBER_HEIGHT},
    },
  });
}

const tapPhotoAt = async (locationY: number) => {
  fireEvent.press(screen.getByTestId('own-session-photo-0'), {
    nativeEvent: {locationY},
  });
  await settleTurns(3);
};

const STATS = ['duration', 'units', 'drinks'].map(
  stat => `session-stat-${stat}`,
);

/** The row of three stats is there, or none of it is. */
function expectStats(isThere: boolean) {
  STATS.forEach(testID => {
    if (isThere) {
      expect(screen.getByTestId(testID)).toBeTruthy();
    } else {
      expect(screen.queryByTestId(testID)).toBeNull();
    }
  });
}

/** Everything the page has for managing the session. */
function expectManagingParts() {
  expect(screen.getByTestId('summary-edit-session')).toBeTruthy();
  expect(screen.getByTestId('summary-session-menu')).toBeTruthy();
  expect(screen.getByTestId('photo-gallery')).toBeTruthy();
  expect(screen.getByTestId('session-menu')).toBeTruthy();
  expect(screen.getByTestId('button-common.confirm')).toBeTruthy();
  expect(screen.getByTestId('session-detail-name')).toHaveTextContent(
    'Advent market',
  );
}

beforeAll(() => Onyx.init({keys: ONYXKEYS}));

beforeEach(async () => {
  jest.clearAllMocks();
  mockPlays.length = 0;
  mockMotion.isReduced = false;
  mockPage.arrive = undefined;
  mockPlatform.isBrowser = false;
  mockPreferences = PREFERENCES;
  mockSessions = {[SESSION_ID]: SESSION};
  // The urls are there for whoever asks for a session that has photos.
  mockedUseUrls.mockImplementation((sessionId, photos) =>
    sessionId && photos && Object.keys(photos).length > 0
      ? FETCHED
      : NOT_FETCHED,
  );
  await Onyx.clear();
  act(() => FeatureFlags.setAccountID(ME));
  await setFlags({SESSION_REPLAY: true});
});

afterEach(() => {
  act(() => FeatureFlags.setAccountID(null));
});

describe('with the replay off', () => {
  beforeEach(() => setFlags({SESSION_REPLAY: false}));

  it('is the page it was, with its row of three stats', async () => {
    await renderPage();
    await arrive();

    expectStats(true);
    expect(screen.getByTestId('session-stat-units')).toHaveTextContent('3');
    expect(screen.getByTestId('session-stat-drinks')).toHaveTextContent('3');
    expectManagingParts();
    // No number block, nothing that looks at touches, and no play.
    expect(mockNumberBlock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('own-session-page')).toBeNull();
    expect(screen.queryByTestId('own-session-scroll')).toBeNull();
    expect(screen.queryByTestId('own-session-summary')).toBeNull();
    expect(mockPlays).toHaveLength(0);
  });

  it('never hears that it arrived, and starts no wait for it', async () => {
    const timers = jest.spyOn(globalThis, 'setTimeout');

    await renderPage();

    expect(mockPage.arrive).toBeUndefined();
    // The wait a page gives its arrival would fire a second after it opened,
    // and draw a page that plays nothing once more.
    expect(startedArrivalWaits(timers)).toBe(0);
    timers.mockRestore();
  });

  it('has no photo on top, and leaves the urls to the photo section', async () => {
    mockSessions = {[SESSION_ID]: {...SESSION, photos: PHOTOS}};

    await renderPage();

    expect(screen.queryByTestId('own-session-photos')).toBeNull();
    expectStats(true);
    expect(mockGallery.mock.lastCall?.[0].photoUrls).toBeUndefined();
    // The page asked for no session's urls.
    expect(mockedUseUrls.mock.calls.every(([sessionId]) => !sessionId)).toBe(
      true,
    );
  });

  it('stays that page when the replay is turned on while it is open', async () => {
    await renderPage();
    await arrive();

    await setFlags({SESSION_REPLAY: true});

    expectStats(true);
    expect(mockNumberBlock).not.toHaveBeenCalled();
    expect(mockPlays).toHaveLength(0);
  });
});

describe('with the replay on, a session without a photo', () => {
  it('has the number and the scale where the three stats were', async () => {
    await renderPage();
    await arrive();
    await land();

    expectStats(false);
    expect(mockNumberBlock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        numbers: expect.objectContaining({units: 3, durationMs: 10_800_000}),
      }),
    );
    expect(mockNumberBlock.mock.lastCall?.[0].isOnPhoto).toBeUndefined();
    expect(screen.queryByTestId('own-session-photos')).toBeNull();
    expectManagingParts();
  });

  it('says the numbers to a screen reader with the name and the day', async () => {
    await renderPage();

    const label = (
      screen.getByTestId('own-session-summary').props as {
        accessibilityLabel?: string;
      }
    ).accessibilityLabel;
    expect(label).toContain('Advent market');
    expect(label).toContain('3 sessionNumbers.units');
    expect(label).toContain('drinks.beer');
  });

  it('starts the wait for its arrival, which the page with the replay off does not', async () => {
    const timers = jest.spyOn(globalThis, 'setTimeout');

    await renderPage();

    expect(startedArrivalWaits(timers)).toBeGreaterThan(0);
    timers.mockRestore();
  });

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

    expectAtRest();
    expect(mockPlays).toHaveLength(1);
  });

  it('plays again on a tap on the number', async () => {
    await renderPage();
    await arrive();
    await land();

    await tapNumber();

    expect(mockPlays).toHaveLength(2);
    expect(drive()?.time.get()).toBe(0);
  });

  it('ends a play where it would have ended on any touch, and takes none', async () => {
    await renderPage();
    await arrive();
    const time = drive()?.time;

    // A touch on edit, the menu, a photo tile or Confirm: the page sees it
    // first and leaves it to them.
    expect(touchPage()).toBe(false);

    expectAtRest();
    expect(drive()?.time).toBe(time);
  });

  it('does not start the next play with the touch that ended one', async () => {
    await renderPage();
    await arrive();

    touchPage();
    await tapNumber();

    expectAtRest();
    expect(mockPlays).toHaveLength(1);

    touchPage();
    await tapNumber();

    expect(mockPlays).toHaveLength(2);
  });

  it('is settled by a touch before the play has begun, and plays the next time', async () => {
    await renderPage();

    expect(touchPage()).toBe(false);
    await arrive();

    expectAtRest();
    expect(mockPlays).toHaveLength(0);

    screen.unmount();
    await renderPage();
    await arrive();

    expect(mockPlays).toHaveLength(1);
  });

  it('ends a play when a finger starts to drag the page', async () => {
    await renderPage();
    await arrive();
    expect(scrollProps().onScrollBeginDrag).toBeDefined();

    dragPage();

    expectAtRest();
    expect(scrollProps().onScrollBeginDrag).toBeUndefined();
  });

  it('does not take a scroll that no drag began for the end of a play, on a phone', async () => {
    await renderPage();
    await arrive();

    expect(scrollProps().onScroll).toBeUndefined();
    scrollPage();

    expect(drive()?.time.get()).toBe(0);
  });

  it('ends a play on any scroll in a browser, where a wheel scrolls with no touch', async () => {
    mockPlatform.isBrowser = true;
    await renderPage();
    await arrive();
    expect(scrollProps().scrollEventThrottle).toBe(16);

    scrollPage();

    expectAtRest();
    expect(scrollProps().onScroll).toBeUndefined();
    expect(scrollProps().scrollEventThrottle).toBeUndefined();
  });

  it('opens settled the second time, and still plays on a tap', async () => {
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

    await tapNumber();

    expect(mockPlays).toHaveLength(2);
  });

  it('is another page for another session, whose night plays from nothing', async () => {
    mockSessions = {
      [SESSION_ID]: SESSION,
      s2: {...SESSION, name: 'Second night'},
    };
    const showSession = await renderPage();
    await arrive();
    await land();
    expectAtRest();

    await showSession('s2');

    // A new page: empty, and waiting to hear that it's in.
    expect(screen.getByTestId('session-detail-name')).toHaveTextContent(
      'Second night',
    );
    expect(drive()?.time.get()).toBe(0);
    expect(mockPlays).toHaveLength(1);

    await arrive();

    expect(mockPlays).toHaveLength(2);
  });

  it('keeps the new top with the switch off, and plays nothing', async () => {
    act(() => setSessionReplayAutoplay(false));
    await settleTurns(3);

    await renderPage();
    await arrive();

    expectStats(false);
    expect(mockNumberBlock).toHaveBeenCalled();
    expect(drive()).toBeUndefined();
    expect(mockPlays).toHaveLength(0);
    // No tap on the number, and nothing looks at the page's touches.
    expect(screen.queryByTestId('own-session-replay', HIDDEN)).toBeNull();
    expect(pageTouchHandler()).toBeUndefined();
  });

  it('offers no tap on a night of one block', async () => {
    mockSessions = {
      [SESSION_ID]: {
        ...SESSION,
        drinks: {[Date.UTC(2026, 11, 10, 20)]: {beer: 1}},
      },
    };

    await renderPage();
    await arrive();

    expectStats(false);
    expect(drive()).toBeUndefined();
    expect(mockPlays).toHaveLength(0);
    expect(screen.queryByTestId('own-session-replay', HIDDEN)).toBeNull();
    expect(pageTouchHandler()).toBeUndefined();
  });

  it('plays a session that is still running, and ends the play when a drink arrives', async () => {
    const running: DrinkingSession = {
      ...SESSION,
      end_time: undefined,
      ongoing: true,
      start_time: Date.now() - 3_600_000,
    };
    mockSessions = {[SESSION_ID]: running};
    const showSession = await renderPage();
    await arrive();
    expect(mockPlays).toHaveLength(1);
    expect(drive()?.time.get()).toBe(0);

    mockSessions = {
      [SESSION_ID]: {
        ...running,
        drinks: {...running.drinks, [Date.now()]: {wine: 1}},
      },
    };
    await showSession(SESSION_ID);

    expectAtRest();
    expect(mockNumberBlock.mock.lastCall?.[0].numbers.units).toBe(4);
  });

  it('waits for the session and the preferences, then plays', async () => {
    mockSessions = undefined;
    mockPreferences = undefined;
    const showSession = await renderPage();
    await arrive();

    // The page is in with nothing of the user's to show yet.
    expect(drive()).toBeUndefined();
    expect(mockPlays).toHaveLength(0);

    mockSessions = {[SESSION_ID]: SESSION};
    await showSession(SESSION_ID);
    expect(mockPlays).toHaveLength(0);

    mockPreferences = PREFERENCES;
    await showSession(SESSION_ID);

    expect(mockPlays).toHaveLength(1);
    expect(drive()?.timeline.steps).toHaveLength(3);
  });
});

describe('with the replay on, a session with photos', () => {
  beforeEach(() => {
    mockSessions = {[SESSION_ID]: {...SESSION, photos: PHOTOS}};
  });

  it('has the photo on top with the number on it, under the header it always had', async () => {
    await renderPage();

    expect(screen.getByTestId('own-session-photos')).toBeTruthy();
    expect(screen.getByTestId('own-session-photo-0')).toBeTruthy();
    expect(screen.getByTestId('own-session-photo-1')).toBeTruthy();
    expect(mockNumberBlock).toHaveBeenLastCalledWith(
      expect.objectContaining({isOnPhoto: true}),
    );
    // The number is on the photo only, and the stats are gone.
    expect(screen.getAllByTestId('session-number-block', HIDDEN)).toHaveLength(
      1,
    );
    expect(screen.queryByTestId('own-session-replay', HIDDEN)).toBeNull();
    expectStats(false);
    // The header keeps back, edit and the menu, so the photo has no back
    // button of its own.
    expect(screen.queryByTestId('own-session-back')).toBeNull();
    expect(screen.getByTestId('header-with-back-button')).toBeTruthy();
    expectManagingParts();
  });

  it('asks for the urls once, for the top and for the photo section', async () => {
    await renderPage();

    // The page asked, and the section got the answer, to ask for none itself.
    expect(mockedUseUrls).toHaveBeenCalledWith(SESSION_ID, PHOTOS);
    expect(mockGallery.mock.lastCall?.[0].photoUrls).toBe(FETCHED);
    expect(mockGallery.mock.lastCall?.[0].photos).toBe(PHOTOS);
  });

  it('plays the night on the number over the photo', async () => {
    await renderPage();
    expect(drive()?.time.get()).toBe(0);

    await arrive();
    expect(mockPlays).toHaveLength(1);

    await land();
    expectAtRest();
  });

  it('plays again on a tap where the number lies, without opening the photo', async () => {
    await renderPage();
    await arrive();
    await land();
    layOutNumber();

    await tapPhotoAt(PHOTO_HEIGHT - NUMBER_HEIGHT + 1);

    expect(mockPlays).toHaveLength(2);
    expect(mockViewer).not.toHaveBeenCalled();
  });

  it('opens the photo in the viewer on a tap above the number, as the owner', async () => {
    await renderPage();
    await arrive();
    await land();
    layOutNumber();

    await tapPhotoAt(PHOTO_HEIGHT - NUMBER_HEIGHT - 1);

    expect(mockPlays).toHaveLength(1);
    const viewer = mockViewer.mock.lastCall?.[0];
    expect(viewer?.initialIndex).toBe(0);
    // Oldest first, with the urls the page fetched.
    expect(viewer?.photos.map(({id, url}) => [id, url])).toEqual([
      ['p1', 'https://signed/one'],
      ['p2', 'https://signed/two'],
    ]);
    // The user's own photos: no owner named, and they can be removed.
    expect(viewer?.ownerID).toBeUndefined();
    expect(viewer?.canRemove).toBe(true);
    expect(viewer?.numbers.units).toBe(3);
  });

  describe('that will not load', () => {
    const gone = {...PHOTO_ONE, path: 'p/gone.jpg'};
    const answerWith = (url: string) =>
      mockedUseUrls.mockReturnValue({
        ...FETCHED,
        photos: {g1: {...gone, url, expires_at: 2e12}},
      });
    beforeEach(() => {
      mockSessions = {[SESSION_ID]: {...SESSION, photos: {g1: gone}}};
      answerWith('https://signed/gone-1');
    });

    it('fetches the urls again once, then has the number under the name', async () => {
      const showSession = await renderPage();

      fireEvent(screen.getByTestId('top-image'), 'error');
      fireEvent(screen.getByTestId('top-image'), 'error');

      // The photo keeps its place for the fresh url.
      expect(refreshUrls).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('own-session-photos')).toBeTruthy();

      answerWith('https://signed/gone-2');
      await showSession(SESSION_ID);
      fireEvent(screen.getByTestId('top-image'), 'error');

      expect(refreshUrls).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('own-session-photos')).toBeNull();
      expect(screen.getByTestId('own-session-replay', HIDDEN)).toBeTruthy();
    });

    it('counts a url that fails in the viewer too once, and leaves the viewer nothing to show', async () => {
      const showSession = await renderPage();
      await tapPhotoAt(1);
      const failInViewer = () =>
        act(() => mockViewer.mock.lastCall?.[0].onPhotoLoadError?.('g1'));

      fireEvent(screen.getByTestId('top-image'), 'error');
      failInViewer();
      expect(refreshUrls).toHaveBeenCalledTimes(1);
      // Counted twice, the photo would be given up by now.
      expect(screen.getByTestId('own-session-photos')).toBeTruthy();

      answerWith('https://signed/gone-2');
      await showSession(SESSION_ID);
      failInViewer();

      // The viewer closes by itself once it has no photo.
      expect(mockViewer.mock.lastCall?.[0].photos).toEqual([]);
      act(() => mockViewer.mock.lastCall?.[0].onClose());
      mockViewer.mockClear();
      await showSession(SESSION_ID);
      expect(mockViewer).not.toHaveBeenCalled();
      expect(screen.getByTestId('own-session-replay', HIDDEN)).toBeTruthy();
    });

    it('leaves the photo section as it was when asking again fails', async () => {
      const showSession = await renderPage();
      const before = mockGallery.mock.lastCall?.[0].photoUrls;
      fireEvent(screen.getByTestId('top-image'), 'error');

      mockedUseUrls.mockReturnValue({...NOT_FETCHED, hasError: true});
      await showSession(SESSION_ID);

      expect(screen.queryByTestId('own-session-photos')).toBeNull();
      const after = mockGallery.mock.lastCall?.[0].photoUrls;
      expect(after?.photos).toBe(before?.photos);
      expect(after?.hasError).toBe(false);
    });
  });

  it('shows the photo section too while the urls are on their way', async () => {
    mockedUseUrls.mockReturnValue({...NOT_FETCHED, isLoading: true});

    await renderPage();

    // The photo's place is there from the start, with the number on it.
    expect(screen.getByTestId('own-session-photos')).toBeTruthy();
    expect(mockNumberBlock).toHaveBeenLastCalledWith(
      expect.objectContaining({isOnPhoto: true}),
    );
    expect(mockGallery.mock.lastCall?.[0].photoUrls?.isLoading).toBe(true);
  });

  it('opens with the number under the name when the urls cannot be had, and takes the photo when they come', async () => {
    // A photo nothing on this device has a url for.
    const unseen = {...PHOTO_ONE, path: 'p/unseen.jpg'};
    mockSessions = {[SESSION_ID]: {...SESSION, photos: {u1: unseen}}};
    mockedUseUrls.mockReturnValue({...NOT_FETCHED, hasError: true});

    const showSession = await renderPage();

    // No empty block where the photo should be: the top of a session
    // without one, and the photo section is told why.
    expect(screen.queryByTestId('own-session-photos')).toBeNull();
    expect(mockNumberBlock.mock.lastCall?.[0].isOnPhoto).toBeUndefined();
    expect(screen.getByTestId('own-session-replay', HIDDEN)).toBeTruthy();
    expect(mockGallery.mock.lastCall?.[0].photoUrls?.hasError).toBe(true);

    mockedUseUrls.mockReturnValue({
      ...FETCHED,
      photos: {
        u1: {...unseen, url: 'https://signed/unseen', expires_at: 2e12},
      },
    });
    await showSession(SESSION_ID);

    expect(screen.getByTestId('own-session-photos')).toBeTruthy();
    expect(mockNumberBlock).toHaveBeenLastCalledWith(
      expect.objectContaining({isOnPhoto: true}),
    );
  });

  it('goes back to the number under the name when the last photo is removed', async () => {
    const showSession = await renderPage();
    await arrive();
    await land();

    mockSessions = {[SESSION_ID]: SESSION};
    await showSession(SESSION_ID);

    expect(screen.queryByTestId('own-session-photos')).toBeNull();
    expect(mockNumberBlock.mock.lastCall?.[0].isOnPhoto).toBeUndefined();
    // The block that takes over is at rest, and plays on a tap.
    expectAtRest();
    expect(mockPlays).toHaveLength(1);
    expect(screen.getByTestId('own-session-replay', HIDDEN)).toBeTruthy();
  });
});

describe('a timed night', () => {
  // The pub quiz, logged live from 20:05 to 01:10, in the user's own drinks.
  const TIMED = timedSession(PUB_QUIZ, {name: 'Pub quiz'}, ME);

  beforeEach(() => {
    mockSessions = {[SESSION_ID]: TIMED};
  });

  /** Where each of these test ids first comes in the page, top down. */
  function placesOf(testIDs: string[]): number[] {
    const page = JSON.stringify(screen.toJSON());
    return testIDs.map(testID => page.indexOf(`"testID":"${testID}"`));
  }

  const line = () => mockNightLine.mock.calls.at(-1)?.[0];

  it('plays in its own rhythm, and has "The night" right above the drinks', async () => {
    await renderPage();
    await arrive();

    expect(drive()?.timeline.night?.groups).toHaveLength(7);
    const [top, nightLine, drinks] = placesOf([
      'own-session-summary',
      'session-night-line',
      'session-drink-beer',
    ]);
    expect(top).toBeGreaterThan(-1);
    expect(nightLine).toBeGreaterThan(top);
    expect(drinks).toBeGreaterThan(nightLine);
  });

  it("hands the line the night and the number block's drive, and keeps it after a play", async () => {
    await renderPage();
    await arrive();

    expect(line()?.night.first).toBe(at('20:05'));
    expect(drive()?.timeline.night?.from).toBe(line()?.night.first);
    expect(line()?.replay).toBe(drive());
    await land();

    expectAtRest();
    expect(line()?.replay).toBe(drive());
  });

  it('has "The night" with the switch off, standing still', async () => {
    await act(async () => {
      setSessionReplayAutoplay(false);
      await Promise.resolve();
    });
    await settleTurns(3);
    await renderPage();
    await arrive();

    expect(screen.getByTestId('session-night-line')).toBeTruthy();
    expect(line()?.replay).toBeUndefined();
  });

  it('has no "The night" on a plain night', async () => {
    mockSessions = {[SESSION_ID]: SESSION};
    await renderPage();
    await arrive();

    expect(screen.queryByTestId('session-night-line')).toBeNull();
    expect(drive()?.timeline.night).toBeUndefined();
  });

  it('has "The night" with Reduce Motion, standing still', async () => {
    mockMotion.isReduced = true;
    await renderPage();
    await arrive();

    expect(screen.getByTestId('session-night-line')).toBeTruthy();
    expect(line()?.replay).toBeUndefined();
    expect(mockPlays).toHaveLength(0);
  });

  it('has "The night" for a session that comes in after the page opened, and plays it', async () => {
    mockSessions = undefined;
    const showSession = await renderPage();
    await arrive();
    expect(screen.queryByTestId('session-night-line')).toBeNull();

    mockSessions = {[SESSION_ID]: TIMED};
    await showSession(SESSION_ID);

    expect(screen.getByTestId('session-night-line')).toBeTruthy();
    expect(mockPlays).toHaveLength(1);
    expect(drive()?.timeline.night?.groups).toHaveLength(7);
    expect(line()?.replay).toBe(drive());
  });

  it('keeps "The night" when the flag goes off while the page is open', async () => {
    await renderPage();
    await arrive();
    expect(mockPlays).toHaveLength(1);
    await setFlags({SESSION_REPLAY: false});

    expect(screen.getByTestId('session-night-line')).toBeTruthy();
    expect(line()?.replay).toBeUndefined();
  });

  it('has no "The night" with the replay off, on the page it was', async () => {
    await setFlags({SESSION_REPLAY: false});
    await renderPage();
    await arrive();

    expect(screen.queryByTestId('session-night-line')).toBeNull();
    expectStats(true);
  });
});

describe('a timed night with photos', () => {
  const photoAt = (path: string, clock: string) => ({
    ...PHOTO_ONE,
    path,
    added_at: at(clock),
  });
  const ONE = photoAt('p/quiz-one.jpg', '20:15');
  const TWO = photoAt('p/quiz-two.jpg', '21:40');
  const nightWith = (photos: SessionPhotos) => ({
    [SESSION_ID]: timedSession(PUB_QUIZ, {photos}, ME),
  });
  const urlsOf = (photos: SessionPhotos): SessionPhotoUrls => ({
    ...FETCHED,
    photos: Object.fromEntries(
      Object.entries(photos).map(([id, photo]) => [
        id,
        {
          ...photo,
          card: undefined,
          url: `https://signed/${photo.path}`,
          expires_at: 2e12,
        },
      ]),
    ),
  });
  const idsInPlay = () => drive()?.timeline.photos?.map(({id}) => id);
  const line = () => mockNightLine.mock.calls.at(-1)?.[0];

  beforeEach(() => {
    mockSessions = nightWith({p1: ONE, p2: TWO});
    mockedUseUrls.mockReturnValue(urlsOf({p1: ONE, p2: TWO}));
  });

  it('has the photos on top step in, and stand on the line', async () => {
    await renderPage();
    await arrive();

    expect(idsInPlay()).toEqual(['p1', 'p2']);
    expect(
      screen.getByTestId('own-session-photo-step-p2', HIDDEN),
    ).toBeTruthy();
    expect(line()?.photos?.map(({id}) => id)).toEqual(['p1', 'p2']);
  });

  describe('that is still running', () => {
    const OPENED_AT = at('22:30');
    /** The first four drinks, the last at 22:25, and no end yet. */
    const runningWith = (photos: SessionPhotos) => ({
      [SESSION_ID]: timedSession(
        PUB_QUIZ.slice(0, 4),
        {photos, ongoing: true, end_time: undefined},
        ME,
      ),
    });
    let clock: jest.SpyInstance<number, []>;
    beforeEach(() => {
      clock = jest.spyOn(Date, 'now').mockReturnValue(OPENED_AT);
      mockSessions = runningWith({p1: ONE, p2: TWO});
    });
    afterEach(() => clock.mockRestore());

    it('takes a photo added after the page opened onto the night: the play ends, and the next has it', async () => {
      const showSession = await renderPage();
      await arrive();
      expect(mockPlays).toHaveLength(1);
      expect(line()?.night.end).toBe(OPENED_AT);

      const photos = {p1: ONE, p2: TWO, p3: photoAt('p/three.jpg', '22:41')};
      mockSessions = runningWith(photos);
      mockedUseUrls.mockReturnValue(urlsOf(photos));
      await showSession(SESSION_ID);

      expectAtRest();
      expect(mockPlays).toHaveLength(1);
      expect(idsInPlay()).toEqual(['p1', 'p2', 'p3']);
      // The line reaches it, so it has a place there.
      expect(line()?.night.end).toBe(at('22:41'));
      expect(line()?.photos?.map(({id}) => id)).toEqual(['p1', 'p2', 'p3']);
    });
  });

  it('has the photos up on a page that opens settled, and steps them in on a tap on the number', async () => {
    await renderPage();
    await arrive();
    await land();
    screen.unmount();
    mockNumberBlock.mockClear();

    await renderPage();
    await arrive();
    // Settled, with no drive, and its photos are there already.
    expect(drive()).toBeUndefined();
    expect(mockPlays).toHaveLength(1);
    const step = screen.getByTestId('own-session-photo-step-p2', HIDDEN);

    layOutNumber();
    await tapPhotoAt(PHOTO_HEIGHT - NUMBER_HEIGHT + 1);

    expect(mockPlays).toHaveLength(2);
    expect(drive()?.time.get()).toBe(0);
    expect(idsInPlay()).toEqual(['p1', 'p2']);
    expect(screen.getByTestId('own-session-photo-step-p2', HIDDEN)).toBe(step);
    expect(mockViewer).not.toHaveBeenCalled();
  });

  it('goes on with the play when only the urls of its photos change', async () => {
    // Asked for, and on their way: the photos keep their places.
    mockedUseUrls.mockReturnValue({...NOT_FETCHED, isLoading: true});
    const showSession = await renderPage();
    await arrive();
    const before = drive();
    expect(mockPlays).toHaveLength(1);

    mockedUseUrls.mockReturnValue(urlsOf({p1: ONE, p2: TWO}));
    await showSession(SESSION_ID);

    expect(drive()).toBe(before);
    expect(drive()?.time.get()).toBe(0);
  });

  it('takes a photo that is left out of the top off the line too', async () => {
    const lost = photoAt('p/never-signed.jpg', '22:30');
    mockSessions = nightWith({p1: ONE, p2: lost});
    mockedUseUrls.mockReturnValue(urlsOf({p1: ONE}));
    await renderPage();
    await arrive();

    expect(idsInPlay()).toEqual(['p1']);
    expect(line()?.photos?.map(({id}) => id)).toEqual(['p1']);
    expect(screen.queryByTestId('own-session-photo-steps', HIDDEN)).toBeNull();
  });
});
