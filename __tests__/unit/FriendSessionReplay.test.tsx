/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and the config's flag names are dictated elsewhere */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the feed and the friend's sessions directly, the way their reads deliver them */

/**
 * The session replay on a friend's session page (docs/session-replay.md, 1
 * and 3). What this pins down: the number block is empty while the page
 * arrives and plays once it has; a tap on the number plays it again; any
 * other touch or a scroll puts the block at rest, a play that runs and one
 * that hasn't begun alike, and the same touch never starts the next; on a
 * photo a tap is the number's only where the number lies, for a phone's touch
 * and for a browser's click; and with the flag off the page is the one it was.
 *
 * The play's clock is held at its start until a test lets it land.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import type * as Reanimated from 'react-native-reanimated';
import type {SessionNightLineProps} from '@components/SessionNight/SessionNightLine';
import type {SessionNumberBlockProps} from '@components/SessionNumberBlock';
import type {SessionPhotoViewerProps} from '@components/SessionPhotoViewer';
import useFriendPreferences from '@hooks/useFriendPreferences';
import useFriendProfile from '@hooks/useFriendProfile';
import * as FeatureFlags from '@libs/FeatureFlags';
import type GetPressLocationY from '@libs/getPressLocationY/types';
import {setSessionReplayAutoplay} from '@userActions/SessionReplay';
import FriendSessionSummary from '@screens/DrinkingSession/FriendSessionSummary';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, Preferences} from '@src/types/onyx';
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

// Where a press landed is worked out the phones' way, and for the tests that
// say so the browsers' way. Both by their full names, or the phones' one
// would be taken for both.
const mockPressLocation: {isInBrowser: boolean} = {isInBrowser: false};
jest.mock('@libs/getPressLocationY', () => {
  const onPhone = jest.requireActual<{default: GetPressLocationY}>(
    '@libs/getPressLocationY/index.native.ts',
  ).default;
  const inBrowser = jest.requireActual<{default: GetPressLocationY}>(
    '@libs/getPressLocationY/index.ts',
  ).default;
  const getPressLocationY: GetPressLocationY = event =>
    mockPressLocation.isInBrowser ? inBrowser(event) : onPhone(event);
  return {__esModule: true, default: getPressLocationY};
});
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
    screen.getByTestId('friend-session-page').props as {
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
  screen.getByTestId('friend-session-scroll').props as {
    onScroll?: () => void;
    onScrollBeginDrag?: () => void;
    scrollEventThrottle?: number;
  };

/** A finger starts to drag the page. */
const dragPage = () =>
  fireEvent(screen.getByTestId('friend-session-scroll'), 'scrollBeginDrag');

/** The page scrolls with no finger on it, as under a mouse wheel. */
const scrollPage = () =>
  fireEvent.scroll(screen.getByTestId('friend-session-scroll'), {
    nativeEvent: {contentOffset: {y: 12}},
  });

function readPlayed() {
  return new Promise<Record<string, Record<string, number>> | undefined>(
    resolve => {
      const connection = Onyx.connectWithoutView({
        key: ONYXKEYS.SESSION_REPLAY_PLAYED,
        callback: value => {
          Onyx.disconnect(connection);
          resolve(value);
        },
      });
    },
  );
}

beforeAll(() => Onyx.init({keys: ONYXKEYS}));

beforeEach(async () => {
  jest.clearAllMocks();
  mockPlays.length = 0;
  mockMotion.isReduced = false;
  mockPage.arrive = undefined;
  mockPressLocation.isInBrowser = false;
  mockPlatform.isBrowser = false;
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

    expectAtRest();
    expect(mockPlays).toHaveLength(1);
  });

  it('keeps the block on one drive from the empty frame to rest', async () => {
    await renderPage();
    const time = drive()?.time;

    await arrive();
    await land();

    // The views that drew the play go on drawing the block.
    expect(
      mockNumberBlock.mock.calls.every(
        ([props]) => props.replay?.time === time,
      ),
    ).toBe(true);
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

    expectAtRest();
    expect(drive()?.time).toBe(time);
  });

  it('does not start the next play with the touch that ended one', async () => {
    await renderPage();
    await arrive();

    // A tap on the number during a play: the page sees it first.
    touchPage();
    fireEvent.press(screen.getByTestId('friend-session-replay', HIDDEN));
    await settleTurns(3);

    expectAtRest();
    expect(mockPlays).toHaveLength(1);

    // The next tap is a new touch.
    touchPage();
    fireEvent.press(screen.getByTestId('friend-session-replay', HIDDEN));
    await settleTurns(3);

    expect(mockPlays).toHaveLength(2);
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
    // A phone scrolls a page by itself while it comes in: insets, layout.
    await renderPage();
    expect(scrollProps().onScroll).toBeUndefined();
    expect(scrollProps().scrollEventThrottle).toBeUndefined();

    scrollPage();
    await arrive();

    // The play starts, and goes on through another such scroll.
    expect(mockPlays).toHaveLength(1);
    expect(scrollProps().onScroll).toBeUndefined();
    scrollPage();
    expect(drive()?.time.get()).toBe(0);
  });

  it('ends a play on any scroll in a browser, where a wheel scrolls with no touch', async () => {
    mockPlatform.isBrowser = true;
    await renderPage();
    await arrive();
    expect(scrollProps().onScroll).toBeDefined();
    expect(scrollProps().scrollEventThrottle).toBe(16);

    scrollPage();

    expectAtRest();
    // And hears no scroll at rest.
    expect(scrollProps().onScroll).toBeUndefined();
    expect(scrollProps().scrollEventThrottle).toBeUndefined();
  });

  describe('touched before the play has begun', () => {
    it('is settled at once by a touch, and the play never starts', async () => {
      await renderPage();
      expect(drive()?.time.get()).toBe(0);

      // A tap on the owner while the page still slides in.
      expect(touchPage()).toBe(false);

      expectAtRest();

      // The page arriving afterwards starts nothing behind what the tap opened.
      await arrive();

      expectAtRest();
      expect(mockPlays).toHaveLength(0);
    });

    it('is settled by a drag', async () => {
      await renderPage();
      expect(scrollProps().onScrollBeginDrag).toBeDefined();

      dragPage();
      await arrive();

      expectAtRest();
      expect(scrollProps().onScrollBeginDrag).toBeUndefined();
      expect(mockPlays).toHaveLength(0);
    });

    it('is settled by a scroll in a browser', async () => {
      mockPlatform.isBrowser = true;
      await renderPage();

      scrollPage();
      await arrive();

      expectAtRest();
      expect(mockPlays).toHaveLength(0);
    });

    it('is not remembered as played, so the next open plays it', async () => {
      await renderPage();
      touchPage();
      await arrive();

      expect(await readPlayed()).toBeUndefined();

      screen.unmount();
      await renderPage();
      await arrive();

      expect(mockPlays).toHaveLength(1);
      expect((await readPlayed())?.[ME]).toBeDefined();
    });

    it('does not play on that touch when it is a tap on the number', async () => {
      await renderPage();

      touchPage();
      fireEvent.press(screen.getByTestId('friend-session-replay', HIDDEN));
      await settleTurns(3);

      expectAtRest();
      expect(mockPlays).toHaveLength(0);

      // The next tap on the number plays it.
      touchPage();
      fireEvent.press(screen.getByTestId('friend-session-replay', HIDDEN));
      await settleTurns(3);

      expect(mockPlays).toHaveLength(1);
    });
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
    // It looks at no touch and hears no scroll.
    expect(pageTouchHandler()).toBeUndefined();
    expect(scrollProps().onScroll).toBeUndefined();
    expect(scrollProps().onScrollBeginDrag).toBeUndefined();
    expect(scrollProps().scrollEventThrottle).toBeUndefined();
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
    expect(pageTouchHandler()).toBeUndefined();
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
    expectAtRest();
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

  describe('in a browser', () => {
    /** How far down the window the photo begins. */
    const PHOTO_TOP = 56;

    /**
     * A click on the photo as a browser's pressable hands it over: React's
     * event around the browser's own click, which says where on the screen it
     * landed and has no `locationY`.
     */
    function clickPhotoAt(y: number, init: MouseEventInit = {}) {
      const nativeEvent = new window.MouseEvent('click', {
        bubbles: true,
        detail: 1,
        clientY: PHOTO_TOP + y,
        ...init,
      });
      expect('locationY' in nativeEvent).toBe(false);
      fireEvent.press(screen.getByTestId('friend-session-photo-0'), {
        nativeEvent,
        currentTarget: {
          getBoundingClientRect: () => ({
            top: PHOTO_TOP,
            left: 0,
            width: WIDTH,
            height: PHOTO_HEIGHT,
          }),
        },
      });
    }

    beforeEach(() => {
      mockPressLocation.isInBrowser = true;
    });

    it('plays again on a click where the number lies, without opening the photo', async () => {
      await renderPage();
      await arrive();
      await land();
      layOutNumber();

      clickPhotoAt(PHOTO_HEIGHT - NUMBER_HEIGHT + 1);
      await settleTurns(3);

      expect(mockPlays).toHaveLength(2);
      expect(mockViewer).not.toHaveBeenCalled();
    });

    it('opens the photo on a click above the number', async () => {
      await renderPage();
      await arrive();
      await land();
      layOutNumber();

      clickPhotoAt(PHOTO_HEIGHT - NUMBER_HEIGHT - 1);
      await settleTurns(3);

      expect(mockPlays).toHaveLength(1);
      expect(mockViewer.mock.calls.at(-1)?.[0].initialIndex).toBe(0);
    });

    it('opens the photo on a click made with a key, wherever the browser puts it', async () => {
      await renderPage();
      await arrive();
      await land();
      layOutNumber();

      clickPhotoAt(PHOTO_HEIGHT - 1, {detail: 0});
      await settleTurns(3);

      expect(mockPlays).toHaveLength(1);
      expect(mockViewer.mock.calls.at(-1)?.[0].initialIndex).toBe(0);
    });

    it('would open the photo on every click if it looked for a touch place', async () => {
      // What the page did before: the phones' way finds no place in a click.
      mockPressLocation.isInBrowser = false;
      await renderPage();
      await arrive();
      await land();
      layOutNumber();

      clickPhotoAt(PHOTO_HEIGHT - 1);
      await settleTurns(3);

      expect(mockPlays).toHaveLength(1);
      expect(mockViewer.mock.calls.at(-1)?.[0].initialIndex).toBe(0);
    });
  });
});

describe('a timed night', () => {
  // The pub quiz, logged live from 20:05 to 01:10, in the friend's own drinks.
  const TIMED = timedSession(PUB_QUIZ, {name: 'Pub quiz'}, OWNER);

  /** Where each of these test ids first comes in the page, top down. */
  function placesOf(testIDs: string[]): number[] {
    const page = JSON.stringify(screen.toJSON());
    return testIDs.map(testID => page.indexOf(`"testID":"${testID}"`));
  }

  it('plays in its own rhythm, with its clock', async () => {
    await seedSession(TIMED);
    await renderPage();
    await arrive();

    const timeline = drive()?.timeline;
    expect(timeline?.night?.groups).toHaveLength(7);
    // Not at an even pace: the waits between its blocks differ.
    const lands = timeline?.steps.map(step => step.at) ?? [];
    const waits = lands
      .slice(1)
      .map((landing, index) => Math.round(landing - lands[index]));
    expect(new Set(waits).size).toBeGreaterThan(1);
  });

  it('has "The night" between the top of the page and the drinks', async () => {
    await seedSession(TIMED);
    await renderPage();
    await arrive();

    const [top, line, drinks] = placesOf([
      'friend-session-summary',
      'session-night-line',
      'friend-session-drink-beer',
    ]);
    expect(top).toBeGreaterThan(-1);
    expect(line).toBeGreaterThan(top);
    expect(drinks).toBeGreaterThan(line);
  });

  it("hands the line the night and the number block's drive, and keeps it after a play", async () => {
    await seedSession(TIMED);
    await renderPage();
    await arrive();

    const line = () => mockNightLine.mock.calls.at(-1)?.[0];
    // The night the play's timeline was made from, 20:05 to 01:05.
    expect(line()?.night.first).toBe(at('20:05'));
    expect(line()?.night.last).toBe(at('01:05'));
    expect(drive()?.timeline.night?.from).toBe(line()?.night.first);
    expect(line()?.replay).toBe(drive());
    await land();

    expectAtRest();
    expect(line()?.replay).toBe(drive());
    expect(screen.getByTestId('session-night-line', HIDDEN)).toBeTruthy();
  });

  it('has no "The night" on a plain night, which plays evenly', async () => {
    await seedSession();
    await renderPage();
    await arrive();

    expect(screen.queryByTestId('session-night-line', HIDDEN)).toBeNull();
    expect(drive()?.timeline.night).toBeUndefined();
  });

  it('has no "The night" with the flag off', async () => {
    await setFlag(false);
    await seedSession(TIMED);
    await renderPage();
    await arrive();

    expect(screen.queryByTestId('session-night-line', HIDDEN)).toBeNull();
    expect(screen.getByTestId('friend-session-drink-beer')).toBeTruthy();
  });

  it('gets no "The night" from a flag that comes on while the page is open', async () => {
    await setFlag(false);
    await seedSession(TIMED);
    await renderPage();
    await arrive();
    await setFlag(true);

    expect(screen.queryByTestId('session-night-line', HIDDEN)).toBeNull();
  });

  it('keeps "The night" when the flag goes off while the page is open, standing still', async () => {
    await seedSession(TIMED);
    await renderPage();
    await arrive();
    expect(mockPlays).toHaveLength(1);
    await setFlag(false);

    expect(screen.getByTestId('session-night-line', HIDDEN)).toBeTruthy();
    expect(mockNightLine.mock.calls.at(-1)?.[0].replay).toBeUndefined();
    expect(drive()).toBeUndefined();
  });

  it('has "The night" for a session that comes in after the page opened, and plays it', async () => {
    await renderPage();
    await arrive();
    expect(screen.queryByTestId('session-night-line', HIDDEN)).toBeNull();

    await seedSession(TIMED);
    await settleTurns(3);

    expect(screen.getByTestId('session-night-line', HIDDEN)).toBeTruthy();
    expect(mockPlays).toHaveLength(1);
    expect(drive()?.timeline.night?.groups).toHaveLength(7);
    expect(mockNightLine.mock.calls.at(-1)?.[0].replay).toBe(drive());
  });

  it('has "The night" with Reduce Motion, standing still', async () => {
    mockMotion.isReduced = true;
    await seedSession(TIMED);
    await renderPage();
    await arrive();

    expect(screen.getByTestId('session-night-line', HIDDEN)).toBeTruthy();
    expect(mockNightLine.mock.calls.at(-1)?.[0].replay).toBeUndefined();
    expect(mockPlays).toHaveLength(0);
  });

  it('has "The night" with the switch off, standing still', async () => {
    await act(async () => {
      setSessionReplayAutoplay(false);
      await Promise.resolve();
    });
    await settleTurns(3);
    await seedSession(TIMED);
    await renderPage();
    await arrive();

    expect(screen.getByTestId('session-night-line', HIDDEN)).toBeTruthy();
    expect(mockNightLine.mock.calls.at(-1)?.[0].replay).toBeUndefined();
    expect(mockPlays).toHaveLength(0);
  });
});

describe('a timed night with photos', () => {
  const photo = (path: string, clock: string) => ({
    path,
    w: 800,
    h: 600,
    added_at: at(clock),
    url: `https://signed/${path}`,
    expires_at: Date.now() + 600_000,
  });

  async function seedNight(photos: Record<string, ReturnType<typeof photo>>) {
    await Onyx.set(ONYXKEYS.SESSION_FEED, {
      items: {
        [`${OWNER}_${SESSION_ID}`]: {
          owner_uid: OWNER,
          session_id: SESSION_ID,
          session: {...timedSession(PUB_QUIZ, {}, OWNER), photos},
        },
      },
    });
  }

  const idsInPlay = () => drive()?.timeline.photos?.map(({id}) => id);
  const line = () => mockNightLine.mock.calls.at(-1)?.[0];

  it('has them step in on the page and stand on the line', async () => {
    await seedNight({p2: photo('two', '21:40'), p1: photo('one', '20:15')});
    await renderPage();
    await arrive();

    expect(idsInPlay()).toEqual(['p1', 'p2']);
    expect(
      screen.getByTestId('friend-session-photo-step-p2', HIDDEN),
    ).toBeTruthy();
    expect(line()?.photos?.map(({id}) => id)).toEqual(['p1', 'p2']);
  });

  it('keeps one drive through a play, however often the page is drawn', async () => {
    await seedNight({p1: photo('one', '20:15'), p2: photo('two', '21:40')});
    await renderPage();
    const before = drive();
    await arrive();
    expect(mockPlays).toHaveLength(1);
    await land();

    expect(drive()).toBe(before);
    expectAtRest();
  });

  it('has them up on a page that opens settled, before a tap plays the night', async () => {
    await seedNight({p1: photo('one', '20:15'), p2: photo('two', '21:40')});
    await renderPage();
    await arrive();
    await land();
    screen.unmount();
    mockNumberBlock.mockClear();

    await renderPage();
    await arrive();

    expect(drive()).toBeUndefined();
    expect(
      screen.getByTestId('friend-session-photo-step-p2', HIDDEN),
    ).toBeTruthy();
  });

  it('has no photo step in when only the first was added on the night', async () => {
    // The first is on the night, and the other was added the next day.
    await seedNight({p1: photo('one', '20:15'), p2: photo('two', '11:00')});
    await renderPage();
    await arrive();

    expect(idsInPlay()).toEqual(['p1']);
    expect(
      screen.queryByTestId('friend-session-photo-steps', HIDDEN),
    ).toBeNull();
  });

  it('has nothing over the photo with the flag off', async () => {
    await setFlag(false);
    await seedNight({p1: photo('one', '20:15'), p2: photo('two', '21:40')});
    await renderPage();
    await arrive();

    expect(
      screen.queryByTestId('friend-session-photo-steps', HIDDEN),
    ).toBeNull();
    expect(screen.getByTestId('friend-session-photo-count')).toBeTruthy();
  });

  it('opens on the first photo with Reduce Motion, the line with its photos', async () => {
    mockMotion.isReduced = true;
    await seedNight({p1: photo('one', '20:15'), p2: photo('two', '21:40')});
    await renderPage();
    await arrive();

    expect(
      screen.queryByTestId('friend-session-photo-steps', HIDDEN),
    ).toBeNull();
    expect(line()?.photos).toHaveLength(2);
    expect(line()?.replay).toBeUndefined();
  });
});
