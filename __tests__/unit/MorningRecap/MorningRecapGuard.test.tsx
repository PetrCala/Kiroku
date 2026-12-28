/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * The morning recap opening by itself (`MorningRecapGuard`,
 * docs/morning-recap.md, 2), against real Onyx and the real chance
 * (`RecapOpening`): when it does, and everything it gives way to.
 */
import {act, cleanup, render} from '@testing-library/react-native';
import React from 'react';
import {BackHandler, Linking} from 'react-native';
import Onyx from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import {ConfigProvider} from '@context/global/ConfigContext';
import SplashScreenStateContext from '@context/global/SplashScreenStateContext';
import type addCameToFrontListenerType from '@libs/addCameToFrontListener';
import * as ForegroundSync from '@libs/ForegroundSync';
import getPlatform from '@libs/getPlatform';
import {setFrontRoute} from '@libs/Navigation/frontRoute';
import MorningRecapGuard from '@libs/Navigation/guards/MorningRecapGuard';
import {NAVIGATE_SETTLE_MS} from '@libs/Navigation/guards/OnboardingGuard';
import Navigation from '@libs/Navigation/Navigation';
import * as RecapOpening from '@libs/RecapOpening';
import * as Modal from '@userActions/Modal';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import type {DrinkingSession, RecapDraft} from '@src/types/onyx';
import {
  leaveAppAndComeBack,
  moveAppTo,
  visitControlCenter,
} from '../../utils/appTrips';
import {buildNight, SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

const ME = 'account-a';
const {night, now, sessionId, sessions} = SAMPLE_NIGHTS.fiveDrinks;
const NOW = now.time;
const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;
const {SYNC_WAIT} = CONST.MORNING_RECAP;
/** The settle window, and what the renders around it take. */
const SETTLED = NAVIGATE_SETTLE_MS + 20;

const {HIDDEN, VISIBLE} = CONST.BOOT_SPLASH_STATE;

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
const mockApp = {isVisible: true, hasFocus: true};
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    isVisible: () => mockApp.isVisible,
    hasFocus: () => mockApp.hasFocus,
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
const navigate = jest.mocked(Navigation.navigate);
let sendUrl: ((event: {url: string}) => void) | undefined;
let pressBack: (() => boolean | null | undefined) | undefined;

/**
 * Moves the clock and lets every timer due by then run. In small steps: React
 * draws nothing until an `act` is over, so in one long one the recap would run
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

const comeToFront = () => act(() => ForegroundSync.markCameToFront());

/** To the background for an hour, and back. */
async function leaveAndReturn(): Promise<void> {
  setAppVisible(false);
  await pass(HOUR);
  setAppVisible(true);
  comeToFront();
}

/** The server has answered what was asked just now. */
const answer = () => change(() => Onyx.set(ONYXKEYS.SYNCED_AS_OF, Date.now()));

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
          <MorningRecapGuard />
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

/** The app is running, and comes back to the front. */
async function launchAndReturn(): Promise<void> {
  await launch();
  await leaveAndReturn();
}

function expectOpened(times = 1): void {
  expect(navigate).toHaveBeenCalledTimes(times);
  if (times) {
    expect(navigate).toHaveBeenLastCalledWith(ROUTES.RECAP);
  }
}

/** The server answers, and there's all the time it could take. */
async function expectNeverOpens(): Promise<void> {
  await answer();
  await pass(SYNC_WAIT * 2);
  expectOpened(0);
}

const getConfig = (flags: Record<string, boolean> = {}) => ({
  app_settings: {},
  maintenance: {maintenance_mode: false},
  feature_flags: {
    MORNING_RECAP: true,
    SESSION_OPS: true,
    SESSION_FEED: true,
    ...flags,
  },
  terms_last_updated: 100,
});

const getMe = (overrides: Record<string, unknown> = {}) => ({
  [ME]: {
    profile: {display_name: 'Me', username_chosen: true},
    onboarding: {completed_at: 1},
    agreed_to_terms_at: 200,
    ...overrides,
  },
});

const storeNight = (stored: Record<string, DrinkingSession>) => ({
  [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: stored},
});

const DRAFT: RecapDraft = {
  sessionId,
  added: [{id: 'added', key: 'beer', question: {type: 'after', from: 0}}],
  takenBack: [],
  step: 1,
};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  slowStorage.unread.clear();
  slowStorage.asked = [];
  mockApp.isVisible = true;
  mockApp.hasFocus = true;
  jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
  mockGetInitialRoute.mockResolvedValue(undefined);
  navigate.mockClear();
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  jest
    .spyOn(Linking, 'addEventListener')
    .mockImplementation((_type, listener) => {
      sendUrl = listener;
      return {
        remove: () => {
          sendUrl = undefined;
        },
      } as ReturnType<typeof Linking.addEventListener>;
    });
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
    [ONYXKEYS.ONGOING_SESSION_DATA]: night,
    ...storeNight(sessions.stored ?? {}),
  });
  jest.useFakeTimers({
    now: NOW,
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  setFrontRoute({key: 'home', name: SCREENS.HOME, params: undefined});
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

describe('opens', () => {
  it('as the app starts, once the server has answered', async () => {
    await launch();
    await pass(SECOND);
    expectOpened(0);
    await answer();
    expectOpened(0);
    await pass(SETTLED);
    expectOpened();
    expect(RecapOpening.getChance()).toBe('opened');
  });

  it('when the answer came while the splash was still up', async () => {
    view = render(<App splash={VISIBLE} />);
    await answer();
    await pass(SYNC_WAIT * 2);
    expectOpened(0);
    view.rerender(<App splash={HIDDEN} />);
    await pass(0);
    await pass(SETTLED);
    expectOpened();
  });

  it('when the app comes back', async () => {
    await launch();
    await pass(SYNC_WAIT * 2);
    expect(RecapOpening.getChance()).toBe('over');
    await leaveAndReturn();
    await answer();
    await pass(SETTLED);
    expectOpened();
  });

  it('when the page gets the focus on web', async () => {
    const addCameToFrontListener = jest.requireActual<{
      default: typeof addCameToFrontListenerType;
      // eslint-disable-next-line import/extensions -- without it the tests get the native file
    }>('@libs/addCameToFrontListener/index.ts').default;
    const stop = addCameToFrontListener(ForegroundSync.markCameToFront);
    jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.WEB);
    await launch();
    await pass(HOUR);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await answer();
    await pass(SETTLED);
    stop();
    expectOpened();
  });

  it("over the session's own live screen", async () => {
    showLive(sessionId);
    // The live screen is in the right panel, which counts as a modal itself.
    await change(() => Onyx.merge(ONYXKEYS.MODAL, {isVisible: true}));
    await launch();
    await answer();
    await pass(SETTLED);
    expectOpened();
  });

  it('while the navigator of the live screen is still mounting', async () => {
    showScreen(NAVIGATORS.RIGHT_MODAL_NAVIGATOR);
    await launch();
    await answer();
    await pass(SETTLED);
    expectOpened(0);
    showLive(sessionId);
    await pass(SETTLED);
    expectOpened();
  });

  it('on a phone that learns late that it has a test install', async () => {
    await change(() =>
      Onyx.set(ONYXKEYS.CONFIG, getConfig({MORNING_RECAP: false})),
    );
    await launch();
    await answer();
    await pass(SECOND);
    await change(() => Onyx.set(ONYXKEYS.CONFIG, getConfig()));
    await pass(SETTLED);
    expectOpened();
  });
});

describe('does not open', () => {
  it('before the server has answered since the return', async () => {
    await launch();
    await answer();
    act(() => RecapOpening.endChance('touch'));
    await leaveAndReturn();
    // Nothing but the answer is missing.
    await pass(SYNC_WAIT - SECOND);
    expectOpened(0);
    await answer();
    await pass(SETTLED);
    expectOpened();
  });

  it('on an answer to what was asked before the return', async () => {
    await launchAndReturn();
    await change(() => Onyx.set(ONYXKEYS.SYNCED_AS_OF, Date.now() - SECOND));
    await pass(SYNC_WAIT * 2);
    expectOpened(0);
  });

  it('after five seconds from the splash going', async () => {
    await launch();
    await pass(SYNC_WAIT);
    await expectNeverOpens();
  });

  it('after five seconds from the return', async () => {
    await launchAndReturn();
    await pass(SYNC_WAIT);
    await expectNeverOpens();
  });

  it('when the settle window would end after the five seconds', async () => {
    await launchAndReturn();
    await pass(SYNC_WAIT - NAVIGATE_SETTLE_MS + 50);
    await expectNeverOpens();
  });

  it('when the timers ran late on a busy phone', async () => {
    await launchAndReturn();
    await answer();
    // The clock goes on, the timers don't.
    jest.setSystemTime(Date.now() + SYNC_WAIT);
    await pass(SETTLED);
    expectOpened(0);
    expect(RecapOpening.getChance()).toBe('over');
  });

  it.each([
    ['on the way', 0],
    ['in the settle window', NAVIGATE_SETTLE_MS / 2],
  ])('after a touch %s', async (_name, wait) => {
    await launch();
    await answer();
    await pass(wait);
    act(() => RecapOpening.endChance('touch'));
    await expectNeverOpens();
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

  it('after the back button on a return', async () => {
    await launchAndReturn();
    act(() => {
      pressBack?.();
    });
    await expectNeverOpens();
  });

  it("over another session's live screen", async () => {
    showLive('another');
    await launch();
    await expectNeverOpens();
  });

  it.each([
    ['another screen', SCREENS.SETTINGS.ROOT],
    ['the recap itself', SCREENS.RECAP],
  ])('over %s, nor when they go Home from there', async (_name, screen) => {
    showScreen(screen);
    await launch();
    await pass(SECOND);
    showHome();
    await expectNeverOpens();
  });

  it('once they are back from another screen', async () => {
    await launch();
    showScreen(SCREENS.SETTINGS.ROOT);
    await pass(100);
    showHome();
    await expectNeverOpens();
  });

  it('after a touch in the last moment', async () => {
    // React runs what opens it a moment after the last render.
    jest.spyOn(Modal, 'areAllModalsHidden').mockImplementation(() => {
      RecapOpening.endChance('touch');
      return true;
    });
    await launch();
    await expectNeverOpens();
    expect(Modal.areAllModalsHidden).toHaveBeenCalledTimes(1);
  });

  it('when the night is over by the end of the settle window', async () => {
    // 30 hours to the second since the last drink.
    const late = buildNight({
      drinks: ['20:00 beer', '23:00 beer'],
      now: '2026-12-27 05:00',
    });
    jest.setSystemTime(late.now.time);
    act(leaveAppAndComeBack);
    await change(() =>
      Onyx.multiSet({
        [ONYXKEYS.ONGOING_SESSION_DATA]: late.night,
        ...storeNight(late.sessions.stored ?? {}),
      }),
    );
    await launch();
    await expectNeverOpens();
  });

  it('once they went from Home to the live screen', async () => {
    await launch();
    showLive(sessionId);
    await expectNeverOpens();
  });

  it('once they left the app, until they are back', async () => {
    await launch();
    await answer();
    setAppVisible(false);
    // On web a short absence is no return.
    setAppVisible(true);
    await expectNeverOpens();
  });

  it('in a page that loads out of sight', async () => {
    mockApp.isVisible = false;
    await launch();
    await answer();
    await pass(SETTLED);
    expectOpened(0);
    setAppVisible(true);
    await pass(SETTLED);
    expectOpened();
  });

  it('for somebody who has just signed in, or for screens that mount anew', async () => {
    // The splash was gone before these screens came.
    view = render(<App splash={HIDDEN} />);
    await expectNeverOpens();
    view.unmount();
    view = render(<App splash={HIDDEN} />);
    await expectNeverOpens();

    await leaveAndReturn();
    await answer();
    await pass(SETTLED);
    expectOpened();
  });

  it('without a night to go through', async () => {
    await change(() =>
      Onyx.set(ONYXKEYS.MORNING_RECAP_DONE, {[sessionId]: NOW}),
    );
    await launch();
    await expectNeverOpens();
  });

  it.each(['MORNING_RECAP', 'SESSION_OPS'])('with %s off', async flag => {
    await change(() => Onyx.set(ONYXKEYS.CONFIG, getConfig({[flag]: false})));
    await launch();
    await expectNeverOpens();
    await leaveAndReturn();
    await expectNeverOpens();
  });
});

describe('a session that was ended elsewhere', () => {
  const ended = {...night, ongoing: false, end_time: NOW - HOUR};

  it('does not open as the note of the answer lands before the sessions do', async () => {
    await launch();
    await answer();
    await pass(NAVIGATE_SETTLE_MS / 2);
    await change(() =>
      Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [ME]: {[sessionId]: ended},
      }),
    );
    await expectNeverOpens();
  });

  it('does not open as the live copy goes last', async () => {
    await launch();
    await answer();
    await pass(NAVIGATE_SETTLE_MS / 2);
    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null));
    await expectNeverOpens();
  });

  it('waits a whole window again when the night comes back', async () => {
    await launch();
    await answer();
    await pass(NAVIGATE_SETTLE_MS - 100);
    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null));
    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, night));
    await pass(NAVIGATE_SETTLE_MS - 100);
    expectOpened(0);
    await pass(200);
    expectOpened();
  });
});

it('waits a whole window when the night goes in the moment it ends', async () => {
  await launch();
  await answer();
  await pass(NAVIGATE_SETTLE_MS - 100);
  // The window ends, and the night goes before that has been drawn.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(150);
    Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
    await jest.advanceTimersByTimeAsync(0);
  });
  expectOpened(0);
  await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, night));
  await pass(NAVIGATE_SETTLE_MS - 100);
  expectOpened(0);
  await pass(200);
  expectOpened();
});

describe('once for each return', () => {
  it('with a recap that stays undone', async () => {
    // A cross that was refused leaves the draft as it is, and not done.
    await change(() => Onyx.set(ONYXKEYS.MORNING_RECAP_DRAFT, DRAFT));
    await launch();
    await answer();
    await pass(SETTLED);
    expectOpened();

    showScreen(SCREENS.RECAP);
    await pass(SECOND);
    showHome();
    await answer();
    await pass(SYNC_WAIT * 2);
    expectOpened(1);

    // Nor when the screens mount anew.
    view.unmount();
    await launch();
    await answer();
    await pass(SYNC_WAIT * 2);
    expectOpened(1);
  });

  it('and again on the next one', async () => {
    await launch();
    await answer();
    await pass(SETTLED);
    expectOpened(1);
    await leaveAndReturn();
    await answer();
    await pass(SETTLED);
    expectOpened(2);
  });

  it('and not after Control Center, with a recap that was put off', async () => {
    // "Finish later" keeps the draft, and the recap isn't done.
    await change(() => Onyx.set(ONYXKEYS.MORNING_RECAP_DRAFT, DRAFT));
    await launch();
    await answer();
    await pass(SETTLED);
    expectOpened(1);
    showScreen(SCREENS.RECAP);
    await pass(SECOND);
    showHome();
    act(visitControlCenter);
    await answer();
    await pass(SYNC_WAIT * 2);
    expectOpened(1);

    await leaveAndReturn();
    await answer();
    await pass(SETTLED);
    expectOpened(2);
  });

  it('nor over somebody who has begun to do something', async () => {
    await launch();
    act(() => RecapOpening.endChance('touch'));
    act(visitControlCenter);
    await expectNeverOpens();
  });

  it('but still after a Face ID check on the way in, in its five seconds', async () => {
    await launchAndReturn();
    await pass(SECOND);
    act(visitControlCenter);
    await pass(SECOND);
    await answer();
    await pass(SETTLED);
    expectOpened();
  });

  it('also when the next one comes before any answer', async () => {
    await launch();
    act(() => RecapOpening.endChance('touch'));
    act(leaveAppAndComeBack);
    await pass(SECOND);
    act(leaveAppAndComeBack);
    // The five seconds count from the second one.
    await pass(SYNC_WAIT - SECOND);
    await answer();
    await pass(SETTLED);
    expectOpened();
  });
});

describe('somebody who is drinking on', () => {
  it('in the same session gets none over it, with a recap in progress', async () => {
    const entry = {...Object.values(night.entries ?? {})[0], ts: NOW - HOUR};
    const entries = {...night.entries, today: entry};
    await change(() =>
      Onyx.multiSet({
        [ONYXKEYS.MORNING_RECAP_DRAFT]: DRAFT,
        [ONYXKEYS.ONGOING_SESSION_DATA]: {...night, entries},
        ...storeNight({[sessionId]: {...night, entries}}),
      }),
    );
    await launch();
    await expectNeverOpens();
  });
});

describe('gives way to', () => {
  /** What is there at the launch, or comes while the recap waits. */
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
      'the notification prompt',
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
    ['a modal over Home', () => Onyx.merge(ONYXKEYS.MODAL, {isVisible: true})],
    [
      'the loading text',
      () => Onyx.set(ONYXKEYS.APP_LOADING_TEXT, 'Just a moment'),
    ],
  ];

  it.each(RIVALS)('%s, there from the start', async (_name, arrange) => {
    await change(arrange);
    await launch();
    await expectNeverOpens();
    expect(RecapOpening.getChance()).toBe('over');
  });

  it('any of them for the whole return, also when it goes at once', async () => {
    await launch();
    await change(() => Onyx.set(ONYXKEYS.APP_LOADING_TEXT, 'Just a moment'));
    await change(() => Onyx.set(ONYXKEYS.APP_LOADING_TEXT, null));
    await expectNeverOpens();
  });

  it.each(RIVALS)('%s in the settle window', async (_name, arrange) => {
    await launch();
    await answer();
    await pass(NAVIGATE_SETTLE_MS / 2);
    await change(arrange);
    await pass(SYNC_WAIT * 2);
    expectOpened(0);
  });

  it('a modal that is coming up over the live screen', async () => {
    showLive(sessionId);
    await change(() =>
      Onyx.merge(ONYXKEYS.MODAL, {
        isVisible: true,
        willAlertModalBecomeVisible: true,
      }),
    );
    await launch();
    await expectNeverOpens();
  });

  it('nothing that has gone stale or was answered', async () => {
    await change(() =>
      Onyx.multiSet({
        [ONYXKEYS.PENDING_FRIEND_INVITE]: {
          code: 'abcdefghjk',
          createdAt: NOW - CONST.FRIEND_INVITE.PENDING_TTL_MS - SECOND,
        },
        [ONYXKEYS.PUSH_NOTIFICATION_PROMPT]: {
          shouldShow: true,
          hasBeenShown: true,
        },
      }),
    );
    await launch();
    await answer();
    await pass(SETTLED);
    expectOpened();
  });

  it('a notice that the record of modals has lost', async () => {
    // A screen that closes under it says that there's no modal any more. The
    // notices themselves are in MorningRecapGuardNotices.test.tsx.
    const close = Modal.setCloseModal(() => {});
    await launch();
    await expectNeverOpens();
    close();
    await leaveAndReturn();
    await answer();
    await pass(SETTLED);
    expectOpened();
  });

  it('a link that started the app', async () => {
    jest
      .spyOn(Linking, 'getInitialURL')
      .mockResolvedValue('kiroku://profile/somebody');
    await launch();
    await expectNeverOpens();
  });

  it('a link that nobody can tell about', async () => {
    jest.spyOn(Linking, 'getInitialURL').mockRejectedValue(new Error('no'));
    await launch();
    await expectNeverOpens();
  });

  it('a notification that started the app, also one that leads Home', async () => {
    mockGetInitialRoute.mockResolvedValue(ROUTES.HOME);
    await launch();
    await expectNeverOpens();
  });

  it('nothing while it is not known yet what started the app', async () => {
    let tell: (route: undefined) => void = () => {};
    mockGetInitialRoute.mockReturnValue(
      new Promise(resolve => {
        tell = resolve;
      }),
    );
    await launch();
    await answer();
    await pass(SETTLED);
    expectOpened(0);
    await act(() => {
      tell(undefined);
      return Promise.resolve();
    });
    await pass(SETTLED);
    expectOpened();
  });

  it('a link while the app is open', async () => {
    await launch();
    act(() => sendUrl?.({url: 'kiroku://'}));
    await expectNeverOpens();
  });

  it.each([
    [
      'a link',
      () => {
        sendUrl?.({url: 'kiroku://'});
      },
    ],
    ['a notification', () => RecapOpening.endChance('notification')],
  ])('%s that arrives before the app counts as back', async (_name, arrive) => {
    await launch();
    setAppVisible(false);
    await pass(HOUR);
    act(() => arrive());
    await pass(100);
    setAppVisible(true);
    comeToFront();
    await expectNeverOpens();

    // That was about one return.
    await leaveAndReturn();
    await answer();
    await pass(SETTLED);
    expectOpened();
  });
});

describe('waits, and loses nothing by it,', () => {
  it.each<[string, () => Promise<unknown>, () => Promise<unknown>]>([
    [
      'for the user record',
      () => Onyx.set(ONYXKEYS.USER_DATA_HYDRATED, false),
      () => Onyx.set(ONYXKEYS.USER_DATA_HYDRATED, true),
    ],
    [
      'for what the terms need',
      () => Onyx.set(ONYXKEYS.IS_LOADING_APP, true),
      () => Onyx.set(ONYXKEYS.IS_LOADING_APP, false),
    ],
    [
      'for the preferences',
      () => Onyx.set(ONYXKEYS.PREFERENCES, null),
      () => Onyx.set(ONYXKEYS.PREFERENCES, {feed_intro_seen_at: 1}),
    ],
    [
      'for the sessions',
      () => Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, null),
      () =>
        Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [ME]: sessions.stored ?? {},
        }),
    ],
  ])('%s', async (_name, takeAway, bring) => {
    await change(takeAway);
    await launch();
    await answer();
    await pass(SECOND);
    expectOpened(0);
    await change(bring);
    await pass(SETTLED);
    expectOpened();
  });
});

it.each([
  ONYXKEYS.MORNING_RECAP_DONE,
  ONYXKEYS.MORNING_RECAP_DRAFT,
  ONYXKEYS.MODAL,
  ONYXKEYS.APP_LOADING_TEXT,
  ONYXKEYS.PENDING_FRIEND_INVITE,
  ONYXKEYS.PUSH_NOTIFICATION_PROMPT,
])('waits until %s is read, on a phone with slow storage', async key => {
  slowStorage.unread.add(key);
  await launch();
  await answer();
  await pass(SECOND);
  expectOpened(0);
  slowStorage.unread.delete(key);
  await change(() => slowStorage.asked.forEach(ask => ask()));
  view.rerender(<App splash={HIDDEN} />);
  await pass(SETTLED);
  expectOpened();
});

// Onyx says "loading" for good then, to every hook that mounts later. The loading
// text is emptied like this at every launch, the draft after every recap.
it.each([
  [ONYXKEYS.MORNING_RECAP_DONE, {other: 1}],
  [ONYXKEYS.MORNING_RECAP_DRAFT, DRAFT],
  [ONYXKEYS.APP_LOADING_TEXT, 'Just a moment'],
  [ONYXKEYS.PENDING_FRIEND_INVITE, {token: 'a', saved_at: 1}],
  [ONYXKEYS.PUSH_NOTIFICATION_PROMPT, {shouldShow: true}],
])(
  'opens when %s was emptied while something else followed it',
  async (key, value) => {
    const other = Onyx.connectWithoutView({key, callback: () => {}});
    await change(() => Onyx.set(key, value as never));
    await change(() => Onyx.merge(key, null));
    await launch();
    await answer();
    await pass(SETTLED);
    expectOpened();
    Onyx.disconnect(other);
  },
);

it('follows no session once the chance is over', async () => {
  const renders = jest.fn();
  view = render(
    <React.Profiler id="guard" onRender={renders}>
      <App splash={VISIBLE} />
    </React.Profiler>,
  );
  await pass(0);
  view.rerender(
    <React.Profiler id="guard" onRender={renders}>
      <App splash={HIDDEN} />
    </React.Profiler>,
  );
  await pass(0);
  act(() => RecapOpening.endChance('touch'));
  renders.mockClear();
  await change(() =>
    Onyx.merge(ONYXKEYS.ONGOING_SESSION_DATA, {note: 'one more'}),
  );
  expect(renders).not.toHaveBeenCalled();
});
