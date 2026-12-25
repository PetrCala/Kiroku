/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by the module shape */

/**
 * Deleting the Firebase user ends the login, and the Apple Watch clears what it
 * holds only when it hears that a person did that. So it is stored before the
 * user goes, and taken back when the user stays.
 */
import type {Auth} from 'firebase/auth';
import * as CloseAccount from '@userActions/CloseAccount';

const mockSteps: string[] = [];
let mockServerError: Error | undefined;
let mockDeleteError: Error | undefined;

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
  },
}));
jest.mock('@userActions/User', () => ({
  reauthentificateUser: () => Promise.resolve(true),
  reauthenticateWithOAuth: () => Promise.resolve({}),
}));

const closeAccount = () =>
  CloseAccount.closeAccount(
    {currentUser: {uid: 'uid-42'}} as unknown as Auth,
    '',
    'secret',
    'password',
  );

beforeEach(() => {
  mockSteps.length = 0;
  mockServerError = undefined;
  mockDeleteError = undefined;
});

it('stores that a person closed the account before the user is deleted', async () => {
  await closeAccount();
  expect(mockSteps).toEqual(['server', 'mark', 'delete', 'firebase']);
});

it('takes that back when the user could not be deleted', async () => {
  mockDeleteError = new Error('requires recent login');
  await expect(closeAccount()).rejects.toThrow('requires recent login');
  expect(mockSteps).toEqual(['server', 'mark', 'delete', 'cancel']);
});

it('stores nothing when the server refused', async () => {
  mockServerError = new Error('refused');
  await expect(closeAccount()).rejects.toThrow('refused');
  expect(mockSteps).toEqual(['server']);
});
