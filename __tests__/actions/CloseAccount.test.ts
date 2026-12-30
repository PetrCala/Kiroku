/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by the module shape */

/**
 * Deleting the Firebase user ends the login, and the Apple Watch clears what it
 * holds only when it hears that a person did that. So it is stored before the
 * user goes, and taken back when Firebase refused to delete the user. After any
 * other failure the user may be gone or not, and the next token tells.
 */
import type {Auth} from 'firebase/auth';
import * as CloseAccount from '@userActions/CloseAccount';

const mockSteps: string[] = [];
let mockServerError: Error | undefined;
let mockDeleteError: Error | undefined;
const mockGetIdToken = jest.fn(() => Promise.reject(new Error('offline')));
const auth: {
  currentUser: {uid: string; getIdToken: typeof mockGetIdToken} | null;
} = {currentUser: null};

function mockStep(name: string, error?: Error): Promise<void> {
  mockSteps.push(name);
  return error ? Promise.reject(error) : Promise.resolve();
}

jest.mock('firebase/auth', () => ({
  deleteUser: () => mockStep('delete', mockDeleteError),
  signOut: () => mockStep('firebase'),
}));
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {merge: () => {}, set: () => {}},
}));
jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: () => mockStep('server', mockServerError),
}));
jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));
jest.mock('@libs/WatchBridge', () => ({
  __esModule: true,
  default: {
    markSignOut: () => mockStep('mark'),
    cancelSignOut: () => {
      mockSteps.push('cancel');
    },
    resumeLogin: () => {
      mockSteps.push('resume');
    },
  },
}));
jest.mock('@userActions/Nearby', () => ({
  forgetOwedTurnOffs: () => {
    mockSteps.push('nearby');
  },
}));
jest.mock('@userActions/User', () => ({
  reauthentificateUser: () => Promise.resolve(true),
  reauthenticateWithOAuth: () => Promise.resolve({}),
}));

const firebaseError = (code: string) => Object.assign(new Error(code), {code});

const closeAccount = () =>
  CloseAccount.closeAccount(auth as unknown as Auth, '', 'secret', 'password');

beforeEach(() => {
  mockSteps.length = 0;
  mockGetIdToken.mockClear();
  auth.currentUser = {uid: 'uid-42', getIdToken: mockGetIdToken};
  mockServerError = undefined;
  mockDeleteError = undefined;
});

it('stores that a person closed the account before the user is deleted', async () => {
  await closeAccount();
  expect(mockSteps).toEqual(['server', 'mark', 'delete', 'nearby', 'firebase']);
});

it('takes that back when Firebase refused to delete the user', async () => {
  mockDeleteError = firebaseError('auth/requires-recent-login');
  await expect(closeAccount()).rejects.toThrow('requires-recent-login');
  expect(mockSteps).toEqual(['server', 'mark', 'delete', 'cancel']);
});

it('keeps it and goes on with the login when the user may be gone', async () => {
  mockDeleteError = firebaseError('auth/network-request-failed');
  await expect(closeAccount()).rejects.toThrow('network-request-failed');
  expect(mockSteps).toEqual(['server', 'mark', 'delete', 'resume']);
  // A new token, not the one at hand: that tells whether the user is gone.
  expect(mockGetIdToken).toHaveBeenCalledWith(true);
});

it('keeps it when Firebase has ended the login', async () => {
  mockDeleteError = firebaseError('auth/user-token-expired');
  const closed = closeAccount();
  auth.currentUser = null;
  await expect(closed).rejects.toThrow('user-token-expired');
  expect(mockSteps).toEqual(['server', 'mark', 'delete']);
});

it('stores nothing when the server refused', async () => {
  mockServerError = new Error('refused');
  await expect(closeAccount()).rejects.toThrow('refused');
  expect(mockSteps).toEqual(['server']);
});
