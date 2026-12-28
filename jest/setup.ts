import '@shopify/flash-list/jestSetup';
import 'react-native-gesture-handler/jestSetup';
import mockStorage from 'react-native-onyx/dist/storage/__mocks__';
import type Animated from 'react-native-reanimated';
import mockConsole from './mockConsole';
import setupMockImages from './setupMockImages';

mockConsole();
setupMockImages();

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */

// Fix missing encoders in the node environment
global.TextEncoder = require('util').TextEncoder;
global.TextDecoder = require('util').TextDecoder;

jest.mock('firebase/app', () => ({
  initializeApp: jest.fn(),
  getApp: jest.fn(),
  getApps: jest.fn().mockImplementation(() => []),
}));

jest.mock('firebase/auth', () => ({
  getAuth: jest.fn(),
  getReactNativePersistence: jest.fn(),
  initializeAuth: jest.fn(),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({}));

// FirebaseApp.native (transitively imported by many modules via getFirebaseAuth)
// imports the modular crashlytics surface, which would otherwise pull in the real
// native @react-native-firebase/app and crash under jest.
jest.mock('@react-native-firebase/crashlytics', () => ({
  getCrashlytics: jest.fn(() => ({})),
  log: jest.fn(),
  recordError: jest.fn(),
  setCrashlyticsCollectionEnabled: jest.fn(),
}));

// FirebasePerformance.native (imported by StartupMetrics, and by
// FriendsOpenMetrics through the friend list) imports the modular perf surface,
// which would otherwise reach the native module and fail the suite on load.
jest.mock('@react-native-firebase/perf', () => ({
  getPerformance: jest.fn(() => ({})),
  trace: jest.fn(() => ({
    putAttribute: jest.fn(),
    putMetric: jest.fn(),
    start: jest.fn(() => Promise.resolve()),
    stop: jest.fn(() => Promise.resolve()),
  })),
}));

// Push notifications (lib/Notification/PushNotification) import the modular
// messaging surface, which would otherwise reach the native module.
jest.mock('@react-native-firebase/messaging', () => ({
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(() => Promise.resolve('mock-fcm-token')),
  deleteToken: jest.fn(() => Promise.resolve()),
  onTokenRefresh: jest.fn(() => jest.fn()),
  onMessage: jest.fn(() => jest.fn()),
  onNotificationOpenedApp: jest.fn(() => jest.fn()),
  getInitialNotification: jest.fn(() => Promise.resolve(null)),
  setBackgroundMessageHandler: jest.fn(),
}));

// Mock react-native-onyx storage layer because the SQLite storage layer doesn't work in jest.
// Mocking this file in __mocks__ does not work because jest doesn't support mocking files that are not directly used in the testing project,
// and we only want to mock the storage layer, not the whole Onyx module.
jest.mock('react-native-onyx/dist/storage', () => mockStorage);

// Mock NativeEventEmitter as it is needed to provide mocks of libraries which include it
jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter');

// Turn off the console logs for timing events. They are not relevant for unit tests and create a lot of noise
jest.spyOn(console, 'debug').mockImplementation((...params: string[]) => {
  if (params.at(0)?.startsWith('Timing:')) {
    return;
  }

  // Send the message to console.log but don't re-used console.debug or else this mock method is called in an infinite loop. Instead, just prefix the output with the word "DEBUG"
  // eslint-disable-next-line no-console
  console.log('DEBUG', ...params);
});

// This mock is required for mocking file systems when running tests
jest.mock('react-native-fs', () => ({
  unlink: jest.fn(
    () =>
      new Promise<void>(res => {
        res();
      }),
  ),
  CachesDirectoryPath: jest.fn(),
}));

// Reanimated's mock loads worklets, whose native part isn't there in a test.
// The session's number block draws through Reanimated, so every test that
// renders a card or a session page gets here.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<typeof Animated>('react-native-reanimated/mock'),
  createAnimatedPropAdapter: jest.fn,
  useReducedMotion: jest.fn,
}));

jest.mock('@src/libs/actions/Timing', () => ({
  start: jest.fn(),
  end: jest.fn(),
}));
