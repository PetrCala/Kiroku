/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by the module shape */

/**
 * A person who signs out ends the Apple Watch's own sign-in too. The server call
 * needs the login that is about to end, so it comes before the Firebase
 * sign-out, at the same time as the push unregister, so that the user waits for
 * one of them. By then the native module has also stored that a person signed
 * out. A login that ends by itself leaves the watch alone.
 *
 * `HttpUtils` signs the user out on a 401, so a refused unlink must not start
 * another sign-out.
 *
 * Runs the real sign-out action, request layer and watch bridge.
 */
import type {Auth} from 'firebase/auth';
import {WRITE_COMMANDS} from '@libs/API/types';
import HttpUtils from '@libs/HttpUtils';
import * as Session from '@userActions/Session';

const mockSteps: string[] = [];
let mockUnregister: () => Promise<void> = () => Promise.resolve();

const mockAuth = {
  currentUser: null as {
    uid: string;
    getIdToken: () => Promise<string>;
  } | null,
  authStateReady: () => Promise.resolve(),
};
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
let mockFirebaseError: Error | undefined;
jest.mock('firebase/auth', () => ({
  signOut: () => {
    if (mockFirebaseError) {
      return Promise.reject(mockFirebaseError);
    }
    mockSteps.push('firebase');
    mockAuth.currentUser = null;
    return Promise.resolve();
  },
}));

let mockFlag = true;
const mockGetWatchState = jest.fn<Promise<unknown>, []>();
let mockStoreSignOut: () => Promise<void> = () => Promise.resolve();
/** The native module. It is read while the imports above run. */
function mockWatchBridge() {
  return {
    getWatchState: () => mockGetWatchState(),
    markSignOut: () => {
      mockSteps.push('mark');
      return mockStoreSignOut();
    },
    cancelSignOut: () => {
      mockSteps.push('cancel');
    },
    clearCredential: () => {
      mockSteps.push('clear');
    },
    updateCredential: () => {},
  };
}
jest.mock('react-native', () => {
  const ReactNative =
    jest.requireActual<Record<PropertyKey, unknown>>('react-native');
  return new Proxy(ReactNative, {
    get: (target, prop) =>
      prop === 'NativeModules'
        ? {WatchBridge: mockWatchBridge()}
        : target[prop],
  });
});
jest.mock('@libs/FeatureFlags', () => ({
  hasConfig: () => mockFlag,
  isEnabled: () => mockFlag,
  subscribe: () => () => {},
}));
jest.mock('@libs/ApiUtils', () => ({
  getKirokuApiEnv: () => 'dev',
  getKirokuApiRoot: () => 'https://api.test',
}));
jest.mock('@libs/Environment/Environment', () => ({
  getEnvironment: () => Promise.resolve('development'),
}));
jest.mock('@userActions/Device', () => ({
  getDeviceID: () => Promise.resolve('phone-1'),
}));

jest.mock('@userActions/PushNotification', () => ({
  unregisterDevice: () => {
    mockSteps.push('push');
    return mockUnregister();
  },
}));
jest.mock('@userActions/SessionDelete', () => ({
  sendHeldSessionDeleteBeforeSignOut: () => Promise.resolve(),
}));
jest.mock('@userActions/App', () => ({KEYS_TO_PRESERVE: []}));
jest.mock('@userActions/DrinkRemoval', () => ({}));
let mockClearNearby: () => Promise<void> = () => Promise.resolve();
jest.mock('@userActions/Nearby', () => ({
  clearNearbyBeforeSignOut: () => mockClearNearby(),
}));
jest.mock('@userActions/Network', () => ({setTimeSkew: () => {}}));
jest.mock('@userActions/PersistedRequests', () => ({}));
jest.mock('@userActions/Plus', () => ({}));
jest.mock('@userActions/QueuedOnyxUpdates', () => ({}));
jest.mock('@userActions/Subscriptions', () => ({forget: () => {}}));
jest.mock('@userActions/Timing', () => ({}));
jest.mock('@userActions/UpdateRequired', () => ({alertUser: () => {}}));
jest.mock('@libs/ErrorUtils', () => ({raiseAppError: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({}));
jest.mock('@libs/Navigation/navigationRef', () => ({}));
jest.mock('@libs/Pusher/pusher', () => ({}));

const mockAlert = jest.fn();
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {
    info: () => {},
    warn: () => {},
    hmmm: () => {},
    alert: () => {
      mockAlert();
    },
  },
}));

/** Answers the unlink. The test decides when, and with which status. */
let answerUnlink: (status: number) => void = () => {};

/** Every other request is refused, as with a login that was revoked. */
function fakeFetch(url: string): Promise<unknown> {
  const answer = (status: number) => ({
    ok: status === 200,
    status,
    headers: {get: () => null},
    json: () => Promise.resolve({jsonCode: status}),
  });
  if (!url.endsWith('/v1/watch/unlink')) {
    return Promise.resolve(answer(401));
  }
  mockSteps.push('watch');
  return new Promise(resolve => {
    answerUnlink = status => resolve(answer(status));
  });
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise(resolve => {
      setImmediate(resolve);
    });
  }
}

const signOut = (options?: {isByPerson: boolean}) =>
  Session.signOut(mockAuth as unknown as Auth, options);

beforeEach(() => {
  mockSteps.length = 0;
  mockAlert.mockClear();
  mockUnregister = () => Promise.resolve();
  mockStoreSignOut = () => Promise.resolve();
  mockClearNearby = () => Promise.resolve();
  mockFirebaseError = undefined;
  mockAuth.currentUser = {
    uid: 'uid-42',
    getIdToken: () => Promise.resolve('token'),
  };
  mockFlag = true;
  mockGetWatchState.mockReset().mockResolvedValue({isWatchAppInstalled: true});
  global.fetch = fakeFetch as unknown as typeof fetch;
});

it('unlinks the watch next to the push unregister, before Firebase signs out', async () => {
  let finishPush = () => {};
  mockUnregister = () =>
    new Promise(resolve => {
      finishPush = resolve;
    });
  signOut();
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch']);

  answerUnlink(200);
  await settle();
  expect(mockSteps).not.toContain('firebase');

  finishPush();
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch', 'firebase']);
});

it('stores that a person signed out before Firebase forgets the user', async () => {
  let finishStoring = () => {};
  mockStoreSignOut = () =>
    new Promise(resolve => {
      finishStoring = resolve;
    });
  signOut();
  await settle();
  answerUnlink(200);
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch']);

  finishStoring();
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch', 'firebase']);
});

it('waits for what else needs the login before Firebase forgets the user', async () => {
  let finishNearby = () => {};
  mockClearNearby = () =>
    new Promise(resolve => {
      finishNearby = resolve;
    });
  signOut();
  await settle();
  answerUnlink(200);
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch']);

  finishNearby();
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch', 'firebase']);
});

it('makes no call when the login is gone already', async () => {
  mockAuth.currentUser = null;
  await signOut();
  expect(mockSteps).toEqual(['push', 'mark', 'clear', 'firebase']);
});

it('leaves the watch alone when the login ended by itself', async () => {
  await signOut({isByPerson: false});
  expect(mockSteps).toEqual(['push', 'firebase']);
});

it('takes the sign-out back when Firebase fails', async () => {
  mockFirebaseError = new Error('storage');
  signOut();
  await settle();
  answerUnlink(200);
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch', 'cancel']);

  mockSteps.length = 0;
  await signOut({isByPerson: false});
  expect(mockSteps).toEqual(['push']);
});

it('unlinks before Firebase signs out also without the flag, if a code went out', async () => {
  mockFlag = false;
  mockGetWatchState.mockResolvedValue({
    isWatchAppInstalled: true,
    linkCodeSentFor: 'uid-42',
  });
  signOut();
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch']);
  answerUnlink(200);
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch', 'firebase']);
});

it('makes no call without the flag when no code ever went out', async () => {
  mockFlag = false;
  await signOut();
  expect(mockSteps).toEqual(['push', 'mark', 'firebase']);
});

it('signs out once when the unlink is refused with a 401', async () => {
  signOut();
  await settle();
  answerUnlink(401);
  await settle();
  expect(mockSteps).toEqual(['push', 'mark', 'watch', 'firebase']);
  expect(mockAlert).not.toHaveBeenCalled();
});

it('leaves the watch alone when a 401 ends the login', async () => {
  HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {}).catch(() => {});
  await settle();
  expect(mockSteps).toEqual(['push', 'firebase']);
});

it('unlinks once when a 401 elsewhere comes during a sign-out', async () => {
  signOut();
  await settle();
  HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {}).catch(() => {});
  await settle();
  answerUnlink(401);
  await settle();
  expect(mockSteps.filter(step => step === 'watch')).toHaveLength(1);
  expect(mockSteps.filter(step => step === 'mark')).toHaveLength(1);
});
