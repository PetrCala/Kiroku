/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Tests for the native permission request helper
 * (src/libs/Permissions/requestPermission.ts). react-native-permissions is
 * mocked in __mocks__/react-native-permissions.ts; getPlatform is pinned to iOS
 * and react-native is reduced to the surface the helper touches.
 */
import {PermissionsAndroid} from 'react-native';
import {RESULTS, requestNotifications} from 'react-native-permissions';
import showAlert from '@components/Alert';
import getPlatform from '@libs/getPlatform';
import requestPermission from '@libs/Permissions/requestPermission';

jest.mock('@components/Alert', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockRequest = jest.fn();
const mockRequestMultiple = jest.fn();
jest.mock('react-native', () => ({
  Linking: {openSettings: jest.fn()},
  PermissionsAndroid: {
    request: (...args: unknown[]): unknown => mockRequest(...args),
    requestMultiple: (...args: unknown[]): unknown =>
      mockRequestMultiple(...args),
    RESULTS: {
      GRANTED: 'granted',
      DENIED: 'denied',
      NEVER_ASK_AGAIN: 'never_ask_again',
    },
    PERMISSIONS: {
      ACCESS_FINE_LOCATION: 'android.permission.ACCESS_FINE_LOCATION',
      ACCESS_COARSE_LOCATION: 'android.permission.ACCESS_COARSE_LOCATION',
    },
  },
}));

jest.mock('@src/CONST', () => ({
  PLATFORM: {IOS: 'ios', ANDROID: 'android', WEB: 'web'},
}));

jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));

const mockWarn = jest.fn();
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {warn: (...args: unknown[]): unknown => mockWarn(...args)},
}));

jest.mock('@libs/Localize', () => ({
  translateLocal: jest.fn((key: string) => key),
}));

const mockAlert = showAlert as jest.Mock;
const mockRequestNotifications = requestNotifications as jest.Mock;

describe('requestPermission on iOS', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('resolves true and shows no alert when notifications are granted', async () => {
    await expect(requestPermission('notifications')).resolves.toBe(true);

    expect(mockRequestNotifications).toHaveBeenCalledTimes(1);
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it('resolves false and explains the denial when notifications are blocked', async () => {
    mockRequestNotifications.mockImplementationOnce(() => ({
      status: RESULTS.BLOCKED,
      settings: {},
    }));

    await expect(requestPermission('notifications')).resolves.toBe(false);

    expect(mockAlert).toHaveBeenCalledTimes(1);
    expect(mockAlert).toHaveBeenCalledWith(
      'permissions.permissionDenied',
      'permissions.appNeedsAccess',
      expect.any(Array),
    );
  });
});

describe('requestPermission for the location on Android', () => {
  const FINE = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  const COARSE = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;

  /** What the system answers for the precise and the approximate location. */
  const answer = (fine: string, coarse: string) =>
    mockRequestMultiple.mockResolvedValue({[FINE]: fine, [COARSE]: coarse});

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getPlatform).mockReturnValue('android' as never);
  });

  afterEach(() => {
    jest.mocked(getPlatform).mockReturnValue('ios' as never);
  });

  it('asks for both together, which Android 12 needs', async () => {
    answer('granted', 'granted');
    await expect(requestPermission('location')).resolves.toBe(true);
    expect(mockRequestMultiple).toHaveBeenCalledWith([FINE, COARSE]);
    expect(mockRequest).not.toHaveBeenCalled();
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it('is not granted with the approximate location alone', async () => {
    answer('denied', 'granted');
    await expect(requestPermission('location')).resolves.toBe(false);
    expect(mockAlert).toHaveBeenCalledTimes(1);
  });

  it('says nothing about a denial when asked not to', async () => {
    answer('never_ask_again', 'never_ask_again');
    await expect(
      requestPermission('location', {shouldAlertOnDenial: false}),
    ).resolves.toBe(false);
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it('counts a request that throws as a denial', async () => {
    mockRequestMultiple.mockRejectedValue(new Error('no activity'));
    await expect(requestPermission('location')).resolves.toBe(false);
    expect(mockWarn).toHaveBeenCalledWith(
      'Failed to request the location permission',
      {error: 'no activity'},
    );
  });
});
