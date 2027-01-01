/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */
/* eslint-disable rulesdir/no-api-in-views -- this test asserts on the mocked API.write pipeline; it is not a view */

/**
 * The screen of a big release opening by itself (docs/whats-new.md, 2 and 3),
 * against real Onyx, the real chance (`RecapOpening`) and the real recap's guard:
 * for whom it opens, everything it gives way to, when it counts as seen, and what
 * it costs somebody who came to log a drink.
 */
import {act, cleanup, render, screen} from '@testing-library/react-native';
import React from 'react';
import {BackHandler, Linking} from 'react-native';
import Onyx from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import WhatsNewHost from '@components/WhatsNew/WhatsNewHost';
import {ConfigProvider} from '@context/global/ConfigContext';
import SplashScreenStateContext from '@context/global/SplashScreenStateContext';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as ForegroundSync from '@libs/ForegroundSync';
import getPlatform from '@libs/getPlatform';
import {setFrontRoute} from '@libs/Navigation/frontRoute';
import MorningRecapGuard from '@libs/Navigation/guards/MorningRecapGuard';
import {NAVIGATE_SETTLE_MS} from '@libs/Navigation/guards/OnboardingGuard';
import Navigation from '@libs/Navigation/Navigation';
import * as RecapOpening from '@libs/RecapOpening';
import type {ReleaseNotes} from '@libs/WhatsNew';
import * as WhatsNewOpening from '@libs/WhatsNew/opening';
import * as Modal from '@userActions/Modal';
import * as PlusActions from '@userActions/Plus';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import type {DrinkingSession, SessionOpRejection} from '@src/types/onyx';
import {
  leaveAppAndComeBack,
  moveAppTo,
  visitControlCenter,
} from '../../utils/appTrips';
import {SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

const ME = 'account-a';
const {night, now, sessionId} = SAMPLE_NIGHTS.fiveDrinks;
const NOW = now.time;
const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;
const {SYNC_WAIT} = CONST.MORNING_RECAP;
/** The settle window, and what the renders around it take. */
const SETTLED = NAVIGATE_SETTLE_MS + 20;

const {HIDDEN, VISIBLE} = CONST.BOOT_SPLASH_STATE;

const LATE_DRINK_REFUSAL: SessionOpRejection = {
  sessionId: 'party',
  type: CONST.SESSION_OP.TYPE.ADD_ENTRY,
  status: 422,
  message: 'outside the window',
  late_drinks: {
    entry: {
      ts: NOW - 72 * HOUR,
      key: CONST.DRINKS.KEYS.BEER,
      count: 1,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    },
  },
  at: NOW,
};

/** How each slide ends, in the order they began. */
const mockSlides: Array<() => void> = [];
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
// A slide ends when the test says so.
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<Record<string, unknown>>(
    'react-native-reanimated/mock',
  ),
  withTiming: (
    value: number,
    _config: unknown,
    onEnd?: (isFinished: boolean) => void,
  ) => {
    mockSlides.push(() => onEnd?.(true));
    return value;
  },
}));
// The screen has its own tests; here it's which release it's for.
jest.mock('@components/WhatsNew/WhatsNewScreen', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({notes}: {notes: ReleaseNotes}) => (
      <Text testID="screen">{notes.version}</Text>
    ),
  };
});
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
/** Every render of what looks for a chance. With the recap off only that asks. */
const mockLook = jest.fn();
jest.mock('@hooks/useOwnLiveSession', () => {
  const actual = jest.requireActual<{default: () => unknown}>(
    '@hooks/useOwnLiveSession',
  );
  return {
    __esModule: true,
    default: function useCountedOwnLiveSession() {
      mockLook();
      return actual.default();
    },
  };
});
jest.mock('@libs/WhatsNew/notes', () => ({__esModule: true, default: []}));
jest.mock('../../../package.json', () => ({
  __esModule: true,
  default: {version: ''},
}));
jest.mock('@libs/API', () => ({write: jest.fn()}));

const mockAuth = {currentUser: {uid: 'account-a'}};
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: mockAuth}),
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
// The night is in Prague, and so is the phone, wherever the tests run.
jest.mock('@libs/MorningRecap/getRecapNow', () => ({
  __esModule: true,
  default: () => ({time: Date.now(), deviceTimezone: 'Europe/Prague'}),
}));
const mockVisibilityListeners = new Set<() => void>();
const mockApp = {isVisible: true};
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    isVisible: () => mockApp.isVisible,
    hasFocus: () => true,
    onVisibilityChange: (listener: () => void) => {
      mockVisibilityListeners.add(listener);
      return () => mockVisibilityListeners.delete(listener);
    },
  },
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), getActiveRoute: jest.fn(() => '')},
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn(), hmmm: jest.fn()},
}));
const mockGetInitialRoute = jest.fn<Promise<string | undefined>, []>();
jest.mock('@userActions/PushNotification', () => ({
  getInitialNotificationRoute: () => mockGetInitialRoute(),
}));
type SlowStorage = {
  /** What the storage of a slow phone hasn't answered yet */
  unread: Set<string>;

  /** Whoever has asked for one of those meanwhile */
  asked: Array<() => void>;
};
jest.mock('react-native-onyx', () => {
  // In here, because modules connect while they're still being imported.
  const slowStorage: SlowStorage = {unread: new Set(), asked: []};
  const actual = jest.requireActual<
    Record<string, unknown> & {
      default: typeof Onyx;
      useOnyx: (...args: unknown[]) => unknown;
    }
  >('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    slowStorage,
    default: {
      ...actual.default,
      connectWithoutView: (
        options: Parameters<typeof Onyx.connectWithoutView>[0],
      ) => {
        if (!slowStorage.unread.has(options.key)) {
          return actual.default.connectWithoutView(options);
        }
        slowStorage.asked.push(() =>
          actual.default.connectWithoutView(options),
        );
        return {id: 'waits', callbackID: 'waits'};
      },
    },
    useOnyx: (key: string, ...rest: unknown[]) => {
      const result = actual.useOnyx(key, ...rest);
      return slowStorage.unread.has(key)
        ? [undefined, {status: 'loading'}]
        : result;
    },
  };
});
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const {slowStorage} = jest.requireMock<{slowStorage: SlowStorage}>(
  'react-native-onyx',
);
const {default: releaseNotes} = jest.requireMock<{default: ReleaseNotes[]}>(
  '@libs/WhatsNew/notes',
);
const {default: pkg} = jest.requireMock<{default: {version: string}}>(
  '../../../package.json',
);
const navigate = jest.mocked(Navigation.navigate);
const write = jest.mocked(API.write);
let pressBack: (() => boolean | null | undefined) | undefined;

/**
 * Moves the clock and lets every timer due by then run. In small steps: React
 * draws nothing until an `act` is over, so in one long one the screen would run
 * out of time before it had a chance, and no test here could catch it opening.
 */
async function pass(ms: number): Promise<void> {
  const step = ms > 60 * SECOND ? ms : 50;
  let left = ms;
  do {
    const next = Math.min(step, left);
    // eslint-disable-next-line no-await-in-loop -- one after another is the point
    await act(async () => {
      await jest.advanceTimersByTimeAsync(next);
    });
    left -= next;
  } while (left > 0);
}

/** A change in Onyx, all the way through. */
async function change(update: () => unknown): Promise<void> {
  // Not awaited: Onyx needs a timer to finish, and the clock stands still.
  act(() => {
    update();
  });
  await pass(0);
  await pass(0);
}

const showScreen = (name: string, params?: Record<string, unknown>) =>
  act(() => setFrontRoute({key: name, name, params}));
const showHome = () => showScreen(SCREENS.HOME);
const showLive = (id: string) =>
  showScreen(SCREENS.DRINKING_SESSION.LIVE, {sessionId: id});

function setAppVisible(isVisible: boolean): void {
  act(() => {
    mockApp.isVisible = isVisible;
    moveAppTo(isVisible ? 'active' : 'background');
    mockVisibilityListeners.forEach(listener => listener());
  });
}

/** To the background for an hour, and back. */
async function leaveAndReturn(): Promise<void> {
  setAppVisible(false);
  await pass(HOUR);
  setAppVisible(true);
  act(() => ForegroundSync.markCameToFront());
}

/** The server has answered what was asked just now. */
const answer = () => change(() => Onyx.set(ONYXKEYS.SYNCED_AS_OF, Date.now()));

/** What `AuthScreens` does with the first finger on any screen. */
const touch = () =>
  act(() => {
    RecapOpening.endChance('touch');
    WhatsNewOpening.noticeTouch();
  });

const finishSlide = () => act(() => mockSlides.splice(0).at(-1)?.());

const renderBelow = jest.fn();
function Below() {
  renderBelow();
  return null;
}

function App({splash}: {splash: string}) {
  const value = React.useMemo(
    () => ({
      splashScreenState: splash as typeof HIDDEN,
      setSplashScreenState: () => {},
    }),
    [splash],
  );
  return (
    <OnyxProvider>
      <ConfigProvider>
        <SplashScreenStateContext.Provider value={value}>
          <WhatsNewHost>
            <MorningRecapGuard />
            <Below />
          </WhatsNewHost>
        </SplashScreenStateContext.Provider>
      </ConfigProvider>
    </OnyxProvider>
  );
}

let view: ReturnType<typeof render>;

/** The app starts, and its splash goes. */
async function launch(): Promise<void> {
  view = render(<App splash={VISIBLE} />);
  await pass(0);
  view.rerender(<App splash={HIDDEN} />);
  await pass(0);
}

/** The version whose screen is there, sliding or up. */
const shownVersion = () =>
  screen.queryByTestId('screen', {includeHiddenElements: true})?.props
    .children as string | undefined;
const stage = () => WhatsNewOpening.getShown()?.stage;

/** It gets everything it needs, and comes all the way up. */
async function openUp(): Promise<void> {
  await answer();
  await pass(SETTLED);
  expect(stage()).toBe('coming');
  finishSlide();
  expect(stage()).toBe('up');
}

/** The server answers, and there's all the time it could take. */
async function expectNeverOpens(): Promise<void> {
  await answer();
  await pass(SYNC_WAIT * 2);
  expect(shownVersion()).toBeUndefined();
}

/** Everything that holds the screen back is about one return only. */
async function expectOpensNextTime(version = '1.0.8'): Promise<void> {
  await leaveAndReturn();
  await answer();
  await pass(SETTLED);
  expect(shownVersion()).toBe(version);
}

/** The versions written as seen. */
const seen = () =>
  write.mock.calls.map(([command, params]) => {
    expect(command).toBe(WRITE_COMMANDS.UPDATE_PREFERENCES);
    return params;
  });

const notesOf = (
  version: string,
  rest: Partial<ReleaseNotes> = {},
): ReleaseNotes => ({
  version,
  date: '2027-01-15',
  opens: true,
  headline: {en: 'News', cs: 'Novinky'},
  items: [],
  ...rest,
});
const small = (version: string) => notesOf(version, {opens: false});

/** What the build has, the newest first. */
const ship = (appVersion: string, ...notes: ReleaseNotes[]) => {
  pkg.version = appVersion;
  releaseNotes.splice(0, releaseNotes.length, ...notes);
};

const getConfig = (flags: Record<string, boolean> = {}) => ({
  app_settings: {},
  maintenance: {maintenance_mode: false},
  feature_flags: {
    WHATS_NEW: true,
    MORNING_RECAP: false,
    SESSION_OPS: true,
    SESSION_FEED: true,
    ...flags,
  },
  terms_last_updated: 100,
});
const setFlags = (flags: Record<string, boolean>) =>
  change(() => Onyx.set(ONYXKEYS.CONFIG, getConfig(flags)));

const getMe = (overrides: Record<string, unknown> = {}) => ({
  [ME]: {
    profile: {display_name: 'Me', username_chosen: true},
    onboarding: {completed_at: 1},
    agreed_to_terms_at: 200,
    ...overrides,
  },
});

const setSeen = (version: string) =>
  change(() =>
    Onyx.merge(ONYXKEYS.PREFERENCES, {whats_new_seen_version: version}),
  );

const storeSessions = (stored: Record<string, DrinkingSession>) => ({
  [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: stored},
});

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  slowStorage.unread.clear();
  slowStorage.asked = [];
  mockSlides.length = 0;
  mockApp.isVisible = true;
  ship('1.0.8-3', notesOf('1.0.8'), small('1.0.7'));
  jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
  mockGetInitialRoute.mockResolvedValue(undefined);
  navigate.mockClear();
  renderBelow.mockClear();
  mockLook.mockClear();
  write.mockReset();
  write.mockImplementation((_command, _params, onyxData) => {
    Onyx.update(onyxData?.optimisticData ?? []);
    return Promise.resolve();
  });
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  jest
    .spyOn(Linking, 'addEventListener')
    .mockReturnValue({remove: () => {}} as ReturnType<
      typeof Linking.addEventListener
    >);
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_type, listener) => {
      pressBack = listener;
      return {
        remove: () => {
          pressBack = undefined;
        },
      };
    });
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.CONFIG]: getConfig(),
    [ONYXKEYS.USER_DATA_HYDRATED]: true,
    [ONYXKEYS.IS_LOADING_APP]: false,
    [ONYXKEYS.USER_DATA_LIST]: getMe(),
    [ONYXKEYS.PREFERENCES]: {feed_intro_seen_at: 1},
    ...storeSessions({}),
  });
  jest.useFakeTimers({
    now: NOW,
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  setFrontRoute({
    key: SCREENS.HOME,
    name: SCREENS.HOME,
    params: undefined,
  });
  // Twice: the first one may still be taken by the test before.
  leaveAppAndComeBack();
  leaveAppAndComeBack();
});

afterEach(async () => {
  cleanup();
  // Whatever Onyx still waits for would hold up the next test.
  await jest.advanceTimersByTimeAsync(1500);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('which screen somebody gets (the table in section 2)', () => {
  /** How it goes for an account from the start of the app to the end. */
  const opensNow = async () => {
    await launch();
    await answer();
    await pass(SETTLED);
    return shownVersion();
  };

  it('1.0.8 after the update from 1.0.7, once', async () => {
    await setSeen('1.0.7');
    await launch();
    await openUp();
    expect(shownVersion()).toBe('1.0.8');
    act(() => WhatsNewOpening.close());
    finishSlide();

    await leaveAndReturn();
    await expectNeverOpens();
  });

  it('the newest big one of those that were skipped, and only that one', async () => {
    ship('1.0.10-1', small('1.0.10'), notesOf('1.0.9'), notesOf('1.0.8'));
    await setSeen('1.0.7');
    await launch();
    await openUp();
    expect(shownVersion()).toBe('1.0.9');
    act(() => WhatsNewOpening.close());
    finishSlide();

    await leaveAndReturn();
    await expectNeverOpens();
  });

  it('none for a release that is not big', async () => {
    ship('1.0.9-1', small('1.0.9'), notesOf('1.0.8'));
    await setSeen('1.0.8');
    expect(await opensNow()).toBeUndefined();
  });

  it('none on the version an account was made on, and then the next big one', async () => {
    // The end of onboarding stores the version of the app.
    await setSeen('1.0.8');
    expect(await opensNow()).toBeUndefined();

    view.unmount();
    act(leaveAppAndComeBack);
    ship('1.0.9-1', notesOf('1.0.9'), notesOf('1.0.8'));
    expect(await opensNow()).toBe('1.0.9');
  });

  it('none that was seen on another device, also if only this answer says so', async () => {
    await launch();
    await change(() =>
      Onyx.multiSet({
        [ONYXKEYS.SYNCED_AS_OF]: Date.now(),
        [ONYXKEYS.PREFERENCES]: {
          feed_intro_seen_at: 1,
          whats_new_seen_version: '1.0.8',
        },
      }),
    );
    await pass(SYNC_WAIT * 2);
    expect(shownVersion()).toBeUndefined();
  });

  it('none that was seen elsewhere when that arrives a moment after the answer', async () => {
    await launch();
    await answer();
    await pass(NAVIGATE_SETTLE_MS / 2);
    await setSeen('1.0.8');
    await pass(SYNC_WAIT * 2);
    expect(shownVersion()).toBeUndefined();
  });

  it('none while its main feature is off, and then it', async () => {
    ship('1.0.8-3', notesOf('1.0.8', {flag: 'NEW_STATISTICS'}));
    await setFlags({NEW_STATISTICS: false});
    expect(await opensNow()).toBeUndefined();

    await setFlags({NEW_STATISTICS: true});
    await expectOpensNextTime();
  });

  it('the newer one where that took its place while the feature was off', async () => {
    ship(
      '1.0.9-1',
      notesOf('1.0.9'),
      notesOf('1.0.8', {flag: 'NEW_STATISTICS'}),
    );
    expect(await opensNow()).toBe('1.0.9');
  });

  it('the first version, for an account from before this', async () => {
    ship('1.0.8-3', notesOf('1.0.8'), notesOf('1.0.7'));
    expect(await opensNow()).toBe('1.0.8');
  });
});

describe.each([
  ['off', false],
  ['on', true],
])('with the recap switched %s', (_name, isRecapOn) => {
  beforeEach(() => setFlags({MORNING_RECAP: isRecapOn}));

  it('opens as the app starts, once the server has answered', async () => {
    await launch();
    await pass(SECOND);
    expect(shownVersion()).toBeUndefined();
    await answer();
    expect(shownVersion()).toBeUndefined();
    await pass(SETTLED);
    expect(shownVersion()).toBe('1.0.8');
  });

  it('starts no slide before things have settled', async () => {
    await launch();
    await answer();
    // In numbers and not by `NAVIGATE_SETTLE_MS`, which would shrink with it.
    await pass(450);
    expect(mockSlides).toHaveLength(0);
    expect(shownVersion()).toBeUndefined();
    await pass(100);
    expect(mockSlides).toHaveLength(1);
    expect(stage()).toBe('coming');
  });

  it('opens when the app comes back', async () => {
    await launch();
    await pass(SYNC_WAIT * 2);
    expect(RecapOpening.getChance()).toBe('over');
    await expectOpensNextTime();
  });

  it('waits while the navigator is still mounting Home', async () => {
    showScreen(NAVIGATORS.BOTTOM_TAB_NAVIGATOR);
    await launch();
    await answer();
    await pass(SECOND);
    expect(shownVersion()).toBeUndefined();
    showHome();
    await pass(SETTLED);
    expect(shownVersion()).toBe('1.0.8');
  });

  it('waits until the app is in sight', async () => {
    mockApp.isVisible = false;
    await launch();
    await answer();
    await pass(SETTLED);
    expect(shownVersion()).toBeUndefined();
    setAppVisible(true);
    await pass(SETTLED);
    expect(shownVersion()).toBe('1.0.8');
  });

  describe('does not open', () => {
    it('with the flag off', async () => {
      await setFlags({MORNING_RECAP: isRecapOn, WHATS_NEW: false});
      await launch();
      await expectNeverOpens();
    });

    it('without an answer from the server, so never offline', async () => {
      await launch();
      await answer();
      touch();
      await leaveAndReturn();
      await pass(SYNC_WAIT * 2);
      expect(shownVersion()).toBeUndefined();
      await expectOpensNextTime();
    });

    it.each([
      ['another screen', SCREENS.SETTINGS.ROOT],
      ['a screen about a drinking session', SCREENS.DRINKING_SESSION.SUMMARY],
    ])('over %s, nor once they are Home', async (_screen, name) => {
      showScreen(name);
      await launch();
      await pass(SECOND);
      showHome();
      await expectNeverOpens();
      await expectOpensNextTime();
    });

    it('once they have been elsewhere for a moment', async () => {
      await launch();
      showScreen(SCREENS.SETTINGS.ROOT);
      await pass(100);
      showHome();
      await expectNeverOpens();
      await expectOpensNextTime();
    });

    it('after a link', async () => {
      jest
        .spyOn(Linking, 'getInitialURL')
        .mockResolvedValue('kiroku://profile/somebody');
      await launch();
      await expectNeverOpens();
      await expectOpensNextTime();
    });

    it('after a tapped notification, also one that leads Home', async () => {
      mockGetInitialRoute.mockResolvedValue(ROUTES.HOME);
      await launch();
      await expectNeverOpens();
      await expectOpensNextTime();
    });

    it('until it is known what started the app', async () => {
      let tell: (route: undefined) => void = () => {};
      mockGetInitialRoute.mockReturnValue(
        new Promise(resolve => {
          tell = resolve;
        }),
      );
      await launch();
      await answer();
      await pass(SECOND);
      expect(shownVersion()).toBeUndefined();
      await act(() => {
        tell(undefined);
        return Promise.resolve();
      });
      await pass(SETTLED);
      expect(shownVersion()).toBe('1.0.8');
    });

    it('after five seconds', async () => {
      await launch();
      await pass(SYNC_WAIT);
      await expectNeverOpens();
      await expectOpensNextTime();
    });

    it('when the timers ran late on a busy phone', async () => {
      await launch();
      await answer();
      // The clock goes on, the timers don't.
      jest.setSystemTime(Date.now() + SYNC_WAIT);
      await pass(SETTLED);
      expect(shownVersion()).toBeUndefined();
    });

    it.each([
      ['before the answer', false],
      ['in the settle window', true],
    ])('after a touch %s', async (_when, hasAnswered) => {
      await launch();
      if (hasAnswered) {
        await answer();
        await pass(NAVIGATE_SETTLE_MS / 2);
      }
      touch();
      await expectNeverOpens();
      await expectOpensNextTime();
    });

    it('after a touch in the last moment', async () => {
      // React runs what opens it a moment after the last render.
      jest.spyOn(Modal, 'areAllModalsHidden').mockImplementation(() => {
        RecapOpening.endChance('touch');
        return true;
      });
      await launch();
      await expectNeverOpens();
      expect(Modal.areAllModalsHidden).toHaveBeenCalled();
    });

    it('after the back button, which still does what it does', async () => {
      await launch();
      let isHandled: boolean | null | undefined;
      act(() => {
        isHandled = pressBack?.();
      });
      expect(isHandled).toBe(false);
      await expectNeverOpens();
    });

    it('for somebody who has just signed in', async () => {
      // The splash was gone before these screens came.
      view = render(<App splash={HIDDEN} />);
      await expectNeverOpens();
    });

    it('while only the live copy of their session is there', async () => {
      await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, night));
      await launch();
      await expectNeverOpens();
      await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null));
      await expectOpensNextTime();
    });

    it('while only the stored copy of their session is there', async () => {
      await change(() => Onyx.multiSet(storeSessions({[sessionId]: night})));
      await launch();
      await expectNeverOpens();
      await change(() =>
        Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [ME]: {[sessionId]: {ongoing: null}},
        }),
      );
      await expectOpensNextTime();
    });

    it('over the offer to undo a deleted session', async () => {
      await change(() =>
        Onyx.set(ONYXKEYS.HELD_SESSION_DELETE, {
          sessionId,
          deletedAt: NOW,
        } as never),
      );
      await launch();
      await expectNeverOpens();
    });

    it('over the page of Kiroku Plus', async () => {
      act(() => PlusActions.setFullScreenUp(true));
      await launch();
      await expectNeverOpens();
      act(() => PlusActions.setFullScreenUp(false));
    });

    it('over a notice that the record of modals has lost', async () => {
      const close = Modal.setCloseModal(() => {});
      await launch();
      await expectNeverOpens();
      close();
      await expectOpensNextTime();
    });
  });

  /** What is there at the launch, or comes while the screen waits. */
  const RIVALS: Array<[string, () => Promise<unknown>]> = [
    [
      'onboarding',
      () =>
        Onyx.merge(
          ONYXKEYS.USER_DATA_LIST,
          getMe({profile: {display_name: 'Me', username_chosen: false}}),
        ),
    ],
    [
      'the terms',
      () =>
        Onyx.merge(ONYXKEYS.USER_DATA_LIST, getMe({agreed_to_terms_at: 50})),
    ],
    [
      'a friend invite that waits',
      () =>
        Onyx.set(ONYXKEYS.PENDING_FRIEND_INVITE, {
          code: 'abcdefghjk',
          createdAt: NOW - SECOND,
        }),
    ],
    [
      'the question about notifications',
      () => Onyx.set(ONYXKEYS.PUSH_NOTIFICATION_PROMPT, {shouldShow: true}),
    ],
    [
      "the feed's one-time screen",
      () => Onyx.set(ONYXKEYS.PREFERENCES, {locale: 'en'} as never),
    ],
    [
      'a modal that is coming up',
      () => Onyx.merge(ONYXKEYS.MODAL, {willAlertModalBecomeVisible: true}),
    ],
    [
      'a notice, a menu or another modal',
      () => Onyx.merge(ONYXKEYS.MODAL, {isVisible: true}),
    ],
    [
      'the loading text',
      () => Onyx.set(ONYXKEYS.APP_LOADING_TEXT, 'Just a moment'),
    ],
  ];

  describe('gives way to', () => {
    it.each(RIVALS)('%s, there from the start', async (_rival, arrange) => {
      await change(arrange);
      await launch();
      await expectNeverOpens();
    });

    it.each(RIVALS)('%s in the settle window', async (_rival, arrange) => {
      await launch();
      await answer();
      await pass(NAVIGATE_SETTLE_MS / 2);
      await change(arrange);
      await pass(SYNC_WAIT * 2);
      expect(shownVersion()).toBeUndefined();
    });

    it.each(RIVALS)('%s while it slides in', async (_rival, arrange) => {
      await launch();
      await answer();
      await pass(SETTLED);
      expect(stage()).toBe('coming');
      await change(arrange);
      expect(shownVersion()).toBeUndefined();
      expect(seen()).toEqual([]);
    });

    it('any of them for the whole return, also when it goes at once', async () => {
      await launch();
      await change(() => Onyx.set(ONYXKEYS.APP_LOADING_TEXT, 'Just a moment'));
      await change(() => Onyx.set(ONYXKEYS.APP_LOADING_TEXT, null));
      await expectNeverOpens();
      await expectOpensNextTime();
    });
  });
});

describe('gives way to what Home asks', () => {
  const sessionFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
  const invite = {invited_by: 'account-b', invited_at: NOW};

  it.each<[string, string, () => Promise<unknown>]>([
    [
      'an invite to a shared session',
      'SHARED_SESSIONS',
      () =>
        Onyx.merge(
          ONYXKEYS.USER_DATA_LIST,
          getMe({session_invites: {party: {session_id: 'party', ...invite}}}),
        ),
    ],
    [
      'an invite to join a session',
      'JOINED_SESSIONS',
      () =>
        Onyx.merge(
          ONYXKEYS.USER_DATA_LIST,
          getMe({
            joined_invites: {
              evening: {joined_id: 'evening', start_time: NOW, ...invite},
            },
          }),
        ),
    ],
    [
      'the question about drinks that came too late',
      'SHARED_SESSIONS',
      () =>
        Onyx.merge(ONYXKEYS.SESSION_OP_REJECTIONS, {op: LATE_DRINK_REFUSAL}),
    ],
  ])('%s', async (_name, flag, arrange) => {
    await setFlags({...sessionFlags, [flag]: true});
    await change(arrange);
    await launch();
    await expectNeverOpens();
  });

  it('the bar about last night', async () => {
    await setFlags({MORNING_RECAP: true});
    await change(() => Onyx.set(ONYXKEYS.MORNING_RECAP_ENDED, {sessionId}));
    await launch();
    await expectNeverOpens();
  });
});

describe('with a night to go through', () => {
  beforeEach(async () => {
    await setFlags({MORNING_RECAP: true});
    await change(() =>
      Onyx.multiSet({
        [ONYXKEYS.ONGOING_SESSION_DATA]: night,
        ...storeSessions({[sessionId]: night}),
      }),
    );
  });

  it('the recap opens, and this waits for the next return', async () => {
    await launch();
    await answer();
    await pass(SETTLED);
    expect(navigate).toHaveBeenCalledWith(ROUTES.RECAP);
    expect(shownVersion()).toBeUndefined();

    // They went through it, and the session is over.
    showScreen(SCREENS.RECAP);
    await change(() =>
      Onyx.multiSet({
        [ONYXKEYS.ONGOING_SESSION_DATA]: null,
        ...storeSessions({[sessionId]: {...night, ongoing: undefined}}),
      }),
    );
    showHome();
    await expectNeverOpens();
    await expectOpensNextTime();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});

it('keeps the recap from opening after it on the same return', async () => {
  await setFlags({MORNING_RECAP: true});
  await launch();
  await openUp();
  act(() => WhatsNewOpening.close());
  finishSlide();
  // Only now does a night arrive.
  await change(() =>
    Onyx.multiSet({
      [ONYXKEYS.ONGOING_SESSION_DATA]: night,
      ...storeSessions({[sessionId]: night}),
    }),
  );
  await pass(SYNC_WAIT * 2);
  expect(navigate).not.toHaveBeenCalled();
});

describe('preferences that are not read yet', () => {
  it('never look like an account that has seen nothing', async () => {
    await change(() => Onyx.set(ONYXKEYS.PREFERENCES, null));
    await launch();
    await answer();
    await pass(SECOND);
    expect(shownVersion()).toBeUndefined();
    await change(() =>
      Onyx.set(ONYXKEYS.PREFERENCES, {
        feed_intro_seen_at: 1,
        whats_new_seen_version: '1.0.8',
      }),
    );
    await pass(SYNC_WAIT * 2);
    expect(shownVersion()).toBeUndefined();
    expect(mockLook).not.toHaveBeenCalled();
  });

  it('are waited for', async () => {
    await change(() => Onyx.set(ONYXKEYS.PREFERENCES, null));
    await launch();
    await answer();
    await pass(SECOND);
    await change(() => Onyx.set(ONYXKEYS.PREFERENCES, {feed_intro_seen_at: 1}));
    await pass(SETTLED);
    expect(shownVersion()).toBe('1.0.8');
  });
});

it.each([
  ONYXKEYS.PREFERENCES,
  ONYXKEYS.ONGOING_SESSION_DATA,
  ONYXKEYS.CACHED_DRINKING_SESSIONS,
  ONYXKEYS.HELD_SESSION_DELETE,
  ONYXKEYS.SESSION_OP_REJECTIONS,
  ONYXKEYS.USER_DATA_LIST,
  ONYXKEYS.MORNING_RECAP_ENDED,
  ONYXKEYS.MODAL,
  ONYXKEYS.APP_LOADING_TEXT,
  ONYXKEYS.PENDING_FRIEND_INVITE,
  ONYXKEYS.PUSH_NOTIFICATION_PROMPT,
])('waits until %s is read, on a phone with slow storage', async key => {
  slowStorage.unread.add(key);
  await launch();
  await answer();
  await pass(SECOND);
  expect(shownVersion()).toBeUndefined();
  slowStorage.unread.delete(key);
  await change(() => slowStorage.asked.forEach(ask => ask()));
  view.rerender(<App splash={HIDDEN} />);
  await pass(0);
  await pass(SETTLED);
  expect(shownVersion()).toBe('1.0.8');
});

// Onyx says "loading" for good then, to every hook that mounts later.
it.each([
  [ONYXKEYS.ONGOING_SESSION_DATA, night],
  [ONYXKEYS.HELD_SESSION_DELETE, {sessionId}],
  [ONYXKEYS.SESSION_OP_REJECTIONS, {one: {sessionId}}],
  [ONYXKEYS.MORNING_RECAP_ENDED, {sessionId}],
  [ONYXKEYS.APP_LOADING_TEXT, 'Just a moment'],
])(
  'opens when %s was emptied while something else followed it',
  async (key, value) => {
    const other = Onyx.connectWithoutView({key, callback: () => {}});
    await change(() => Onyx.set(key, value));
    await change(() => Onyx.merge(key, null));
    await launch();
    await answer();
    await pass(SETTLED);
    expect(shownVersion()).toBe('1.0.8');
    Onyx.disconnect(other);
  },
);

describe('counts as seen', () => {
  it('when it is all the way up, and not before', async () => {
    await launch();
    await answer();
    await pass(SETTLED);
    await pass(SECOND);
    expect(seen()).toEqual([]);

    finishSlide();
    expect(seen()).toEqual([{whats_new_seen_version: '1.0.8'}]);
    expect(RecapOpening.getChance()).toBe('over');
  });

  it('once, however often the slide ends', async () => {
    await launch();
    await answer();
    await pass(SETTLED);
    const [end] = mockSlides;
    act(end);
    act(end);
    act(() => WhatsNewOpening.close());
    finishSlide();
    expect(seen()).toHaveLength(1);
  });

  it('with the version of its notes, which can be older than the app', async () => {
    ship(
      '1.0.10-4',
      small('1.0.10'),
      notesOf('1.0.9', {flag: 'NEW_STATISTICS'}),
      notesOf('1.0.8'),
    );
    await setFlags({NEW_STATISTICS: false});
    await launch();
    await openUp();
    expect(seen()).toEqual([{whats_new_seen_version: '1.0.8'}]);

    // So 1.0.9 still has its turn on the day its feature is switched on.
    act(() => WhatsNewOpening.close());
    finishSlide();
    await setFlags({NEW_STATISTICS: true});
    await expectOpensNextTime('1.0.9');
  });

  it('by an account whose app is killed with the screen open', async () => {
    await launch();
    await openUp();
    view.unmount();
    act(leaveAppAndComeBack);
    await launch();
    await expectNeverOpens();
    expect(seen()).toHaveLength(1);
  });

  it('not when the app is killed, or put away, while it slides in', async () => {
    await launch();
    await answer();
    await pass(SETTLED);
    setAppVisible(false);
    expect(shownVersion()).toBeUndefined();
    await pass(HOUR);
    setAppVisible(true);
    act(() => ForegroundSync.markCameToFront());
    await answer();
    await pass(SETTLED);
    expect(shownVersion()).toBe('1.0.8');
    expect(seen()).toEqual([]);

    view.unmount();
    expect(WhatsNewOpening.getShown()).toBeUndefined();
    act(leaveAppAndComeBack);
    await launch();
    await answer();
    await pass(SETTLED);
    expect(shownVersion()).toBe('1.0.8');
  });
});

describe('a touch while it slides in', () => {
  const beginToOpen = async () => {
    await launch();
    await answer();
    await pass(SETTLED);
    expect(stage()).toBe('coming');
  };

  it('takes it away at once, and it has not been seen', async () => {
    await beginToOpen();
    touch();
    expect(shownVersion()).toBeUndefined();
    finishSlide();
    await pass(SYNC_WAIT * 2);
    expect(shownVersion()).toBeUndefined();
    expect(seen()).toEqual([]);
    await expectOpensNextTime();
  });

  it('so does the back button, which still does what it does', async () => {
    await beginToOpen();
    let isHandled: boolean | null | undefined;
    act(() => {
      isHandled = pressBack?.();
    });
    expect(isHandled).toBe(false);
    expect(shownVersion()).toBeUndefined();
  });

  it('and so does another screen that opens, and a session that starts', async () => {
    await beginToOpen();
    showLive('new');
    expect(shownVersion()).toBeUndefined();

    showHome();
    await expectOpensNextTime();
    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, night));
    expect(shownVersion()).toBeUndefined();
    expect(seen()).toEqual([]);
  });

  it('comes back on the first return after the session they started', async () => {
    await beginToOpen();
    touch();
    showLive(sessionId);
    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, night));
    await leaveAndReturn();
    await expectNeverOpens();

    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null));
    showHome();
    await expectNeverOpens();
    await expectOpensNextTime();
  });

  it('is not needed for the five seconds, which it began within', async () => {
    await launch();
    await pass(SYNC_WAIT - SETTLED - 50);
    await answer();
    await pass(SETTLED);
    expect(stage()).toBe('coming');
    await pass(SECOND);
    expect(stage()).toBe('coming');
  });
});

describe('goes, and has not been seen, when there is nothing to open any more', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['it was seen on another device', () => setSeen('1.0.8')],
    ['the flag goes off', () => setFlags({WHATS_NEW: false})],
    [
      'the preferences are emptied',
      () => change(() => Onyx.set(ONYXKEYS.PREFERENCES, null)),
    ],
  ])('%s while it slides in', async (_reason, arrange) => {
    await launch();
    await answer();
    await pass(SETTLED);
    expect(stage()).toBe('coming');

    await arrange();
    expect(shownVersion()).toBeUndefined();
    // The slide can still end after that.
    finishSlide();
    await pass(SYNC_WAIT * 2);
    expect(shownVersion()).toBeUndefined();
    expect(seen()).toEqual([]);
  });
});

describe('once it is up', () => {
  it('stays through Control Center, and is not there twice', async () => {
    await launch();
    await openUp();
    act(visitControlCenter);
    await answer();
    await pass(SYNC_WAIT * 2);
    expect(stage()).toBe('up');
    expect(seen()).toHaveLength(1);
  });

  it('goes with Home, when a notification opens another screen', async () => {
    await launch();
    await openUp();
    showScreen(SCREENS.SETTINGS.ROOT);
    expect(shownVersion()).toBeUndefined();
    showHome();
    await expectNeverOpens();
  });

  it('goes with the account', async () => {
    await launch();
    await openUp();
    view.unmount();
    expect(WhatsNewOpening.getShown()).toBeUndefined();
  });
});

describe('costs nothing', () => {
  const opener = jest.fn();
  /** The app, and every render that isn't the screens' own. */
  const launchProfiled = async () => {
    const draw = (splash: string) => (
      <React.Profiler id="app" onRender={opener}>
        <App splash={splash} />
      </React.Profiler>
    );
    view = render(draw(VISIBLE));
    await pass(0);
    view.rerender(draw(HIDDEN));
    await pass(0);
  };
  const logDrinks = async () => {
    touch();
    showLive(sessionId);
    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, night));
    await change(() => Onyx.multiSet(storeSessions({[sessionId]: night})));
    await change(() =>
      Onyx.merge(ONYXKEYS.ONGOING_SESSION_DATA, {note: 'one more'}),
    );
    touch();
  };
  const changeTabs = () => {
    touch();
    showScreen(SCREENS.STATISTICS.ROOT);
    touch();
    showHome();
  };

  it.each<[string, () => unknown]>([
    ['with the flag off', () => setFlags({WHATS_NEW: false})],
    ['with nothing to open', () => setSeen('1.0.8')],
  ])(
    '%s, as somebody touches, changes tabs and logs drinks',
    async (_name, arrange) => {
      await arrange();
      await launchProfiled();
      // On the chance of the first five seconds the recap's hook lets go.
      await pass(SYNC_WAIT * 2);
      opener.mockClear();
      changeTabs();
      await logDrinks();
      changeTabs();
      expect(opener).not.toHaveBeenCalled();
    },
  );

  it('with notes waiting, once the first touch is past', async () => {
    await launchProfiled();
    touch();
    opener.mockClear();
    changeTabs();
    await logDrinks();
    expect(opener).not.toHaveBeenCalled();
  });

  it('with notes waiting, back in a live session', async () => {
    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, night));
    await launch();
    // So that's what counts it.
    expect(mockLook).toHaveBeenCalled();
    touch();
    showLive(sessionId);
    mockLook.mockClear();
    await leaveAndReturn();
    await answer();
    await change(() =>
      Onyx.merge(ONYXKEYS.ONGOING_SESSION_DATA, {note: 'one more'}),
    );
    await pass(SETTLED);
    expect(mockLook).not.toHaveBeenCalled();
  });

  it('with notes that turn up while somebody is in a live session', async () => {
    await setSeen('1.0.8');
    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, night));
    showLive(sessionId);
    await launch();
    await change(() => Onyx.set(ONYXKEYS.PREFERENCES, {feed_intro_seen_at: 1}));
    await answer();
    await pass(SETTLED);
    expect(RecapOpening.isOpenToWhatsNew()).toBe(true);
    expect(mockLook).not.toHaveBeenCalled();
  });

  it('for the screens below, when it comes, is up and goes', async () => {
    await launch();
    renderBelow.mockClear();
    await openUp();
    act(() => WhatsNewOpening.close());
    finishSlide();
    expect(shownVersion()).toBeUndefined();
    expect(renderBelow).not.toHaveBeenCalled();
  });
});
