/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test drives the network and locale keys directly */

/**
 * The app/device context on feedback and bug reports, through the real write
 * pipeline (API.write -> SequentialQueue -> PersistedRequests), with only the
 * HTTP layer stubbed.
 */
import Onyx from 'react-native-onyx';
import DeviceInfo from 'react-native-device-info';
import {reportABug, submitFeedback} from '@libs/actions/Feedback';
import {WRITE_COMMANDS} from '@libs/API/types';
import getAndroidDeviceDetails from '@libs/getSubmissionContext/getDeviceDetails/index.android';
import type GetDeviceDetails from '@libs/getSubmissionContext/getDeviceDetails/types';
import BaseLocaleListener from '@libs/Localize/LocaleListener/BaseLocaleListener';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import pkg from '../../package.json';

// The web file is named in full: a bare `index` resolves to the iOS one here.
const getWebDeviceDetails = jest.requireActual<{default: GetDeviceDetails}>(
  '../../src/libs/getSubmissionContext/getDeviceDetails/index.ts',
).default;

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));

// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

// Flush microtasks + a few macrotask ticks so real Onyx writes and the
// SequentialQueue settle (jsdom lacks setImmediate, so avoid it).
async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

beforeAll(() => {
  jest.useRealTimers();
  Onyx.init({keys: ONYXKEYS});
  BaseLocaleListener.connect();
});

beforeEach(async () => {
  await Onyx.clear();
  await settle();
  mockXhr.mockReset();
  mockXhr.mockResolvedValue({
    jsonCode: 200,
    onyxData: [],
    lastUpdateID: 0,
    previousUpdateID: 0,
  });
});

describe('feedback and bug report context', () => {
  it.each([
    ['feedback', submitFeedback, WRITE_COMMANDS.SUBMIT_FEEDBACK],
    ['bug report', reportABug, WRITE_COMMANDS.REPORT_BUG],
  ])(
    'sends a queued %s with the context from submit time',
    async (_name, submit, command) => {
      await Onyx.set(ONYXKEYS.NVP_PREFERRED_LOCALE, CONST.LOCALES.CS_CZ);
      await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: true});
      await settle();

      submit('it broke');
      await settle();
      expect(mockXhr).not.toHaveBeenCalled();

      // The language and the OS both change while the report waits.
      jest.mocked(DeviceInfo.getSystemVersion).mockReturnValue('19.0');
      await Onyx.set(ONYXKEYS.NVP_PREFERRED_LOCALE, CONST.LOCALES.EN);
      await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
      await settle();
      jest.mocked(DeviceInfo.getSystemVersion).mockReturnValue('18.1');

      expect(mockXhr).toHaveBeenCalledTimes(1);
      expect(mockXhr).toHaveBeenCalledWith(
        command,
        expect.objectContaining({
          text: 'it broke',
          context: {
            appVersion: pkg.version,
            buildNumber: '10',
            platform: 'ios',
            osVersion: '18.1',
            deviceModel: 'device-model',
            locale: 'cs_cz',
          },
        }),
      );
    },
  );
});

describe('device details per platform', () => {
  it('names the manufacturer with the model on Android', () => {
    expect(getAndroidDeviceDetails()).toEqual({
      buildNumber: '10',
      osVersion: '18.1',
      deviceModel: 'Maker Model',
    });
  });

  it('reports the OS and browser on web, with no build number', () => {
    jest
      .spyOn(window.navigator, 'userAgent', 'get')
      .mockReturnValue(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
      );
    expect(getWebDeviceDetails()).toEqual({
      osVersion: 'Mac OS 10.15.7',
      deviceModel: 'Chrome 140.0.0.0',
    });
  });
});
