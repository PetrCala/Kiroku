/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {digestStringAsync} from 'expo-crypto';
import type * as DeviceHash from '@libs/Nearby/deviceHash';

const mockGetDeviceID = jest.fn<Promise<string | null>, []>();
jest.mock('@userActions/Device', () => ({
  getDeviceID: () => mockGetDeviceID(),
}));
jest.mock('expo-crypto', () => {
  const {createHash} = jest.requireActual<{
    createHash: (algorithm: string) => {
      update: (data: string) => {digest: (encoding: string) => string};
    };
  }>('crypto');
  return {
    __esModule: true,
    CryptoDigestAlgorithm: {SHA256: 'SHA-256'},
    digestStringAsync: jest.fn((_algorithm: string, data: string) =>
      Promise.resolve(createHash('sha256').update(data).digest('hex')),
    ),
  };
});
const mockDigest = jest.mocked(digestStringAsync);

/** The published test vector for "abc". */
const HASH_OF_ABC =
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

let deviceHash: typeof DeviceHash;

beforeEach(() => {
  jest.clearAllMocks();
  mockGetDeviceID.mockResolvedValue('abc');
  // It remembers for as long as the app runs, so each test starts the app.
  jest.isolateModules(() => {
    deviceHash = require<typeof DeviceHash>('@libs/Nearby/deviceHash');
  });
});

it('is the lowercase SHA-256 of the id, worked out once', async () => {
  mockDigest.mockResolvedValueOnce(HASH_OF_ABC.toUpperCase());
  const listener = jest.fn();
  deviceHash.subscribeToDeviceHash(listener);
  expect(deviceHash.getDeviceHash()).toBeUndefined();
  const both = [deviceHash.loadDeviceHash(), deviceHash.loadDeviceHash()];
  await expect(Promise.all(both)).resolves.toEqual([HASH_OF_ABC, HASH_OF_ABC]);
  await deviceHash.loadDeviceHash();
  expect(deviceHash.getDeviceHash()).toBe(HASH_OF_ABC);
  expect(mockDigest).toHaveBeenCalledTimes(1);
  expect(mockDigest).toHaveBeenCalledWith('SHA-256', 'abc');
  expect(listener).toHaveBeenCalledTimes(1);
});

it.each<[string, () => void]>([
  [
    'there is no id yet',
    () => {
      mockGetDeviceID.mockResolvedValueOnce(null);
    },
  ],
  [
    'the browser has no crypto',
    () => {
      mockDigest.mockRejectedValueOnce(new Error('insecure'));
    },
  ],
])('is not known while %s, and tries again', async (_name, arrange) => {
  arrange();
  await expect(deviceHash.loadDeviceHash()).resolves.toBeNull();
  expect(deviceHash.getDeviceHash()).toBeNull();
  await expect(deviceHash.loadDeviceHash()).resolves.toBe(HASH_OF_ABC);
});
