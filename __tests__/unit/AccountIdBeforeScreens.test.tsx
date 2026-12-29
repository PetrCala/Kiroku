/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open delivers it */

/**
 * The flags must know who is signed in before the first signed-in screen reads
 * one. An experiment decides by account, so a screen that is a moment early
 * draws the wrong version and then swaps it in front of the person.
 *
 * It rests on an order: Firebase tells its listeners in the order they
 * subscribed, and the one in `src/setup` has to be in before the one in
 * `Kiroku`. This runs the real `setup`, `Kiroku`, `useFeatureFlag` and Onyx on
 * a stand-in for Firebase, with React free to render between two listeners.
 */
import React from 'react';
import Onyx from 'react-native-onyx';
import {act, create} from 'react-test-renderer';
import type {ReactTestRenderer} from 'react-test-renderer';
import useFeatureFlag from '@hooks/useFeatureFlag';
import * as FeatureFlags from '@libs/FeatureFlags';
import Kiroku from '@src/Kiroku';
import ONYXKEYS from '@src/ONYXKEYS';
import setup from '@src/setup';

type User = {uid: string} | null;
type Listener = (user: User) => void;

// Buckets 479 and 5851 in `aa_check_1`: on either side of a share of 50.
const IN_TREATMENT = 'AbCdEfGhIjKlMnOpQrStUvWxYz01';
const IN_CONTROL = 'k3Jd8sPq1LmZx7VbN5cR2tYw9HgF';

/** Firebase Auth as the app sees it, with its listeners in the order they came. */
const mockAuth = {
  currentUser: null as User,
  listeners: [] as Listener[],
  onAuthStateChanged(listener: Listener) {
    mockAuth.listeners.push(listener);
    return () => {
      mockAuth.listeners = mockAuth.listeners.filter(
        candidate => candidate !== listener,
      );
    };
  },
};

let mockPlatformSetup: () => void = () => {};

/** What the signed-in screens saw, render by render. */
const mockReads: Array<{accountID: unknown; isFeedOn: boolean}> = [];

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  initFirebaseAuth: () => mockAuth,
  getFirebaseAuth: () => mockAuth,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: mockAuth}),
}));

// The navigator shows the signed-in screens as soon as it's told to.
jest.mock('@libs/Navigation/NavigationRoot', () => {
  function MockScreen() {
    const isFeedOn = useFeatureFlag('SESSION_FEED');
    mockReads.push({accountID: FeatureFlags.getAccountID(), isFeedOn});
    return null;
  }
  return {
    __esModule: true,
    default: ({authenticated}: {authenticated: boolean}) =>
      authenticated ? <MockScreen /> : null,
  };
});

// The rest of what `setup` starts.
jest.mock('@src/setup/platformSetup', () => ({
  __esModule: true,
  default: () => mockPlatformSetup(),
}));
jest.mock('@src/setup/suppressSkiaPathDeprecationWarnings', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@userActions/App', () => ({
  resetBootstrapStateForColdLaunch: () => {},
  updateLastRoute: () => {},
}));
jest.mock('@userActions/Calendar', () => ({
  resetCalendarStateForColdLaunch: () => {},
}));
jest.mock('@userActions/Device', () => ({setDeviceID: () => {}}));
jest.mock('@userActions/Subscriptions', () => ({
  initialize: () => {},
  identify: () => {},
}));
jest.mock('@libs/IntlPolyfill', () => ({__esModule: true, default: () => {}}));
jest.mock('@libs/E2EHooks', () => ({__esModule: true, default: () => {}}));
jest.mock('@libs/Environment/Environment', () => ({
  getEnvironment: () => Promise.resolve('production'),
}));
jest.mock('@libs/ProductEvents', () => ({init: () => {}}));
jest.mock('@libs/StartupMetrics', () => ({
  __esModule: true,
  default: {init: () => {}},
}));
jest.mock('@libs/WatchBridge', () => ({
  __esModule: true,
  default: {init: () => {}},
}));

// The rest of what `Kiroku` renders and calls.
function mockNothing() {
  return {__esModule: true, default: () => null};
}
jest.mock('@components/SplashScreenHider', () => mockNothing());
jest.mock('@components/Modals/UnderMaintenanceModal', () => mockNothing());
jest.mock('@components/UpdateAppModal', () => mockNothing());
jest.mock('@components/Modals/ForceUpdateModal', () => mockNothing());
jest.mock('@components/VerifyEmailModal', () => mockNothing());
jest.mock('@components/Modals/AccountSuspendedModal', () => mockNothing());
jest.mock('@components/FullscreenLoadingIndicator', () => mockNothing());
jest.mock('@components/DevMenuButton', () => mockNothing());
jest.mock('@hooks/useNativeAppearanceSync', () => mockNothing());
jest.mock('@hooks/useCurrentUserData', () => mockNothing());
jest.mock('@hooks/useBootGate', () => ({
  __esModule: true,
  default: () => ({
    isReady: () => true,
    markReady: () => {},
    markAuth: () => {},
    markOnyxMigrated: () => {},
    onSplashHidden: () => {},
    contextValue: {},
  }),
}));
jest.mock('@context/global/ConfigContext', () => ({
  useConfig: () => ({config: undefined}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: () => {}, setIsNavigationReady: () => {}},
}));
jest.mock('@libs/migrateOnyx', () => ({
  __esModule: true,
  default: () => Promise.resolve('done'),
}));
jest.mock('@libs/BootSplash', () => ({
  __esModule: true,
  default: {hide: () => Promise.resolve()},
}));
jest.mock('@libs/ActiveClientManager', () => ({init: () => {}}));
jest.mock('@libs/UserUtils', () => ({
  shouldShowVerifyEmailModal: () => false,
  shouldShowUpdateModal: () => false,
}));
jest.mock('@libs/setCrashlyticsUserId', () => ({
  __esModule: true,
  default: () => {},
}));

let app: ReactTestRenderer | undefined;

function mount() {
  app = create(<Kiroku />);
}

/**
 * Let React and Onyx do whatever they have waiting. By turns of the event loop,
 * as in `settleTurns`, but without its `act`: the app is mounted outside one.
 */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    // eslint-disable-next-line no-await-in-loop -- one turn after another
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

/**
 * Tell the listeners about a user, first come first told, and let React render
 * after each. That's the worst case: whoever is told before the flags know the
 * account shows its screens without it.
 */
async function announce(user: User) {
  mockAuth.currentUser = user;
  for (const listener of [...mockAuth.listeners]) {
    // eslint-disable-next-line no-await-in-loop -- one after another is the point
    await act(async () => {
      listener(user);
      await settle();
    });
  }
}

async function configure() {
  await Onyx.set(ONYXKEYS.CONFIG, {
    app_settings: {},
    maintenance: {maintenance_mode: false},
    feature_flags: {EXPERIMENTS: true},
    experiments: {
      SESSION_FEED: {
        id: 'aa_check_1',
        status: 'running',
        treatment: 50,
        min_version: '1.0.0',
        started_at: 1_800_000_000_000,
        planned_end_at: 1_802_000_000_000,
        steps: [{at: 1_800_000_000_000, treatment: 50}],
      },
    },
  });
}

beforeEach(() => {
  mockAuth.currentUser = null;
  mockAuth.listeners = [];
  mockPlatformSetup = () => {};
  mockReads.length = 0;
});

afterEach(async () => {
  await act(async () => {
    app?.unmount();
    await settle();
  });
});

// `index.js` runs `setup`, and the system mounts the app after it. On web
// `setup` mounts it itself, in `platformSetup`, before it gets to Firebase.
it.each([
  ['after setup, as on native', setup, mount],
  [
    'by setup, as on web',
    () => {
      mockPlatformSetup = mount;
      setup();
    },
    () => {},
  ],
])(
  'the app mounted %s never shows a screen without its account',
  async (_, start, afterwards) => {
    // Outside `act`, so that React schedules its work the way it does in the app.
    const environment = globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean};
    environment.IS_REACT_ACT_ENVIRONMENT = false;
    start();
    afterwards();
    await settle();
    environment.IS_REACT_ACT_ENVIRONMENT = true;
    await act(configure);
    // The one in `setup` and the one in `Kiroku`.
    expect(mockAuth.listeners).toHaveLength(2);

    await announce({uid: IN_TREATMENT});
    expect(mockReads.length).toBeGreaterThan(0);
    expect(new Set(mockReads.map(read => JSON.stringify(read)))).toEqual(
      new Set([JSON.stringify({accountID: IN_TREATMENT, isFeedOn: true})]),
    );

    // Signed out, and the next account is on the other side of the split.
    await announce(null);
    expect(FeatureFlags.getAccountID()).toBeNull();
    mockReads.length = 0;
    await announce({uid: IN_CONTROL});
    expect(mockReads.length).toBeGreaterThan(0);
    expect(new Set(mockReads.map(read => JSON.stringify(read)))).toEqual(
      new Set([JSON.stringify({accountID: IN_CONTROL, isFeedOn: false})]),
    );
  },
);
