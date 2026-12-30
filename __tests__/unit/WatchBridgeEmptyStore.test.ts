/**
 * The watch bridge waits until every key it reads has been heard from once
 * (src/libs/WatchBridge/index.ios.ts). That holds only as long as Onyx also
 * reports a key that was never stored: one that stayed silent would keep the
 * credential from the watch for good. So this runs on the real Onyx.
 */
import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';

const mockUpdateCredential = jest.fn<void, [unknown]>();

jest.mock('react-native', () => {
  const reactNative =
    jest.requireActual<Record<'NativeModules', Record<string, unknown>>>(
      'react-native',
    );
  reactNative.NativeModules.WatchBridge = {
    updateCredential: (payload: unknown) => mockUpdateCredential(payload),
    clearCredential: jest.fn(),
  };
  return reactNative;
});

const mockUser = {
  uid: 'uid-42',
  getIdTokenResult: () =>
    Promise.resolve({
      token: 'id-token',
      expirationTime: '2026-07-08T12:00:00.000Z',
    }),
};
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: mockUser,
    authStateReady: () => Promise.resolve(),
    onIdTokenChanged: (listener: (user: unknown) => void) => listener(mockUser),
  }),
}));

it('pushes the credential of a user with nothing stored yet', async () => {
  Onyx.init({keys: ONYXKEYS});
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const watchBridge = require<{
    default: {init: () => void};
  }>('@libs/WatchBridge');
  watchBridge.default.init();
  await waitForBatchedUpdates();
  await waitForBatchedUpdates();

  expect(mockUpdateCredential).toHaveBeenCalledTimes(1);
  expect(mockUpdateCredential).toHaveBeenCalledWith(
    expect.objectContaining({uid: 'uid-42', watchRebuild: false}),
  );
});
