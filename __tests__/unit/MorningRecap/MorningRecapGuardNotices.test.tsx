/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * The notices that `Kiroku` puts next to the screens, and the terms: the
 * morning recap doesn't open under any of them. They're the real ones, in our
 * real `Modal`, because the recap knows them only by what that reports.
 */
import {act, cleanup, render} from '@testing-library/react-native';
import React from 'react';
import {Linking} from 'react-native';
import Onyx from 'react-native-onyx';
import AccountSuspendedModal from '@components/Modals/AccountSuspendedModal';
import UnderMaintenanceModal from '@components/Modals/UnderMaintenanceModal';
import OnyxProvider from '@components/OnyxProvider';
import UpdateAppModal from '@components/UpdateAppModal';
import VerifyEmailModal from '@components/VerifyEmailModal';
import {ConfigProvider} from '@context/global/ConfigContext';
import SplashScreenStateContext from '@context/global/SplashScreenStateContext';
import {setFrontRoute} from '@libs/Navigation/frontRoute';
import MorningRecapGuard from '@libs/Navigation/guards/MorningRecapGuard';
import {NAVIGATE_SETTLE_MS} from '@libs/Navigation/guards/OnboardingGuard';
import Navigation from '@libs/Navigation/Navigation';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import {leaveAppAndComeBack} from '../../utils/appTrips';
import {SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

const ME = 'account-a';
const {night, now, sessions} = SAMPLE_NIGHTS.fiveDrinks;
const {HIDDEN, VISIBLE} = CONST.BOOT_SPLASH_STATE;

const mockAuth = {
  currentUser: {
    uid: 'account-a',
    email: 'someone@example.com',
    emailVerified: false,
    reload: () => Promise.resolve(),
  },
};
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
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), getActiveRoute: jest.fn(() => '')},
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn(), hmmm: jest.fn()},
}));
jest.mock('@userActions/PushNotification', () => ({
  getInitialNotificationRoute: () => Promise.resolve(undefined),
}));
jest.mock('@userActions/Session', () => ({signOut: jest.fn()}));
jest.mock('@userActions/User', () => ({}));
jest.mock('@userActions/Link', () => ({openExternalLink: jest.fn()}));
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

// What the notices look like is of no interest here.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('expo-glass-effect', () => ({
  GlassView: () => null,
  isLiquidGlassAvailable: () => false,
}));
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));
jest.mock('@libs/Navigation/AppNavigator/Navigators/Overlay', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ColorSchemeWrapper', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Modal/ReanimatedModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => () => ({})}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getModalStyles: () => ({modalStyle: {}, modalContainerStyle: {}}),
    getSafeAreaPadding: () => ({}),
    getModalPaddingStyles: () => ({}),
  }),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({isSmallScreenWidth: true, shouldUseNarrowLayout: true}),
}));
jest.mock('@hooks/useKeyboardState', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 0, right: 0, bottom: 0, left: 0}),
}));
jest.mock('@components/SafeAreaConsumer', () => ({
  __esModule: true,
  default: ({
    children,
  }: {
    children: (insets: {
      safeAreaPaddingBottomStyle: Record<string, number>;
    }) => React.ReactNode;
  }) => children({safeAreaPaddingBottomStyle: {}}),
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Header', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ConfirmContent', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DotIndicatorMessage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable', () => ({
  PressableWithFeedback: () => null,
}));
jest.mock('@components/SignOutConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SuccessAnimation', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => ({__esModule: true, default: () => null}));
jest.mock('@components/TextInput', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/TermsScreenContent', () => ({
  __esModule: true,
  default: () => null,
}));

const CONFIG = {
  app_settings: {},
  maintenance: {maintenance_mode: false},
  feature_flags: {MORNING_RECAP: true, SESSION_OPS: true},
};

/** In small steps, because React draws nothing until an `act` is over. */
async function pass(ms: number): Promise<void> {
  let left = ms;
  do {
    const next = Math.min(50, left);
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

function App({splash, notice}: {splash: string; notice: React.ReactNode}) {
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
          {notice}
          <MorningRecapGuard />
        </SplashScreenStateContext.Provider>
      </ConfigProvider>
    </OnyxProvider>
  );
}

/** The server answers, and the settle window passes. */
async function answer(): Promise<void> {
  await change(() => Onyx.set(ONYXKEYS.SYNCED_AS_OF, Date.now()));
  await pass(NAVIGATE_SETTLE_MS + 20);
}

async function launch(notice: React.ReactNode) {
  const view = render(<App splash={VISIBLE} notice={notice} />);
  await pass(0);
  view.rerender(<App splash={HIDDEN} notice={notice} />);
  await pass(0);
  return view;
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.mocked(Navigation.navigate).mockClear();
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.CONFIG]: CONFIG,
    [ONYXKEYS.USER_DATA_HYDRATED]: true,
    [ONYXKEYS.IS_LOADING_APP]: false,
    [ONYXKEYS.USER_DATA_LIST]: {
      [ME]: {
        profile: {display_name: 'Me', username_chosen: true},
        onboarding: {completed_at: 1},
        agreed_to_terms_at: 200,
      },
    },
    [ONYXKEYS.PREFERENCES]: {feed_intro_seen_at: 1},
    [ONYXKEYS.ONGOING_SESSION_DATA]: night,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: sessions.stored},
  });
  jest.useFakeTimers({
    now: now.time,
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  setFrontRoute({key: 'home', name: SCREENS.HOME, params: undefined});
  leaveAppAndComeBack();
});

afterEach(async () => {
  cleanup();
  // Whatever Onyx still waits for would hold up the next test.
  await jest.advanceTimersByTimeAsync(1500);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const comeToFront = () => act(leaveAppAndComeBack);

it('opens without a notice', async () => {
  await launch(null);
  await answer();
  expect(Navigation.navigate).toHaveBeenCalledWith(ROUTES.RECAP);
});

describe.each<[string, React.ReactElement]>([
  ['update', <UpdateAppModal key="notice" />],
  ['maintenance', <UnderMaintenanceModal key="notice" config={CONFIG} />],
  ['verify email', <VerifyEmailModal key="notice" />],
  ['suspended', <AccountSuspendedModal key="notice" />],
])('with the %s notice', (_name, notice) => {
  it('waits for the next return without it', async () => {
    const view = await launch(notice);
    await answer();
    await pass(CONST.MORNING_RECAP.SYNC_WAIT);
    expect(Navigation.navigate).not.toHaveBeenCalled();

    view.rerender(<App splash={HIDDEN} notice={null} />);
    await answer();
    expect(Navigation.navigate).not.toHaveBeenCalled();
    comeToFront();
    await answer();
    expect(Navigation.navigate).toHaveBeenCalledWith(ROUTES.RECAP);
  });

  it('stays away when a screen that closed says there is no modal', async () => {
    await launch(notice);
    await change(() =>
      Onyx.merge(ONYXKEYS.MODAL, {
        isVisible: false,
        willAlertModalBecomeVisible: false,
      }),
    );
    comeToFront();
    await answer();
    expect(Navigation.navigate).not.toHaveBeenCalled();
  });
});
