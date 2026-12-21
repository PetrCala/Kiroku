/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * UserConnectionProvider is the only writer of the NETWORK key's connectivity
 * fields. NetworkStore reads that key to hold writes while offline and to
 * flush the queue when connectivity resumes, so this is the app's whole
 * offline-detection path (NetworkConnection.subscribeToNetInfo was never
 * switched on and is gone, #1871).
 */
import type {NetInfoState} from '@react-native-community/netinfo';
import NetInfo from '@react-native-community/netinfo';
import {act, render} from '@testing-library/react-native';
import React from 'react';
import type {OnyxEntry} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import {UserConnectionProvider} from '@context/global/UserConnectionContext';
import FirebaseCrashlytics from '@libs/Firebase/FirebaseCrashlytics';
import * as NetworkStore from '@libs/Network/NetworkStore';
import type CONFIG from '@src/CONFIG';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Network} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/Firebase/FirebaseCrashlytics', () => ({
  __esModule: true,
  default: {logBreadcrumb: jest.fn(), recordNonFatal: jest.fn()},
}));

// Emulator and local-web builds are pinned online and skip the API probe; a
// local env file must not be able to flip that here.
jest.mock('@src/CONFIG', () => {
  const actual = jest.requireActual<{default: typeof CONFIG}>('@src/CONFIG');
  return {
    __esModule: true,
    default: {
      ...actual.default,
      IS_USING_EMULATORS: false,
      IS_USING_LOCAL_WEB: false,
    },
  };
});

const {ONLINE, OFFLINE} = CONST.NETWORK.NETWORK_STATUS;

type ConnectivityFields = Pick<
  NetInfoState,
  'isConnected' | 'isInternetReachable'
>;
const CONNECTED: ConnectivityFields = {
  isConnected: true,
  isInternetReachable: true,
};
const DISCONNECTED: ConnectivityFields = {
  isConnected: false,
  isInternetReachable: false,
};
// A network Android has joined but not validated yet: right after every
// network change, and for good on networks that block the OS's own check.
const UNVALIDATED: ConnectivityFields = {
  isConnected: true,
  isInternetReachable: false,
};

let netInfoListener: ((state: NetInfoState) => void) | undefined;
const mockFetch = jest.fn<
  Promise<{ok: boolean}>,
  [string, {signal: AbortSignal}]
>();
const logBreadcrumb = FirebaseCrashlytics.logBreadcrumb as jest.Mock;
const recordNonFatal = FirebaseCrashlytics.recordNonFatal as jest.Mock;

/** A request the network swallows: it ends only when the caller aborts it. */
function hang(
  _url: string,
  {signal}: {signal: AbortSignal},
): Promise<{ok: boolean}> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')));
  });
}

const PROBE_TIMEOUT_MS = 6000;

// Let NetInfo promises, the API probe and Onyx writes run to completion.
async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

function readNetwork(): Promise<OnyxEntry<Network>> {
  return new Promise(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read outside any component
    const connection = Onyx.connect({
      key: ONYXKEYS.NETWORK,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

async function renderProvider() {
  const view = render(<UserConnectionProvider>{null}</UserConnectionProvider>);
  await act(settle);
  return view;
}

async function emitNetInfo(state: ConnectivityFields) {
  await act(async () => {
    netInfoListener?.(state as NetInfoState);
    await settle();
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  global.fetch = mockFetch as unknown as typeof fetch;
});

beforeEach(() => {
  netInfoListener = undefined;
  (NetInfo.addEventListener as jest.Mock).mockImplementation(
    (listener: (state: NetInfoState) => void) => {
      netInfoListener = listener;
      return jest.fn();
    },
  );
  (NetInfo.fetch as jest.Mock).mockResolvedValue(CONNECTED);
  mockFetch.mockReset();
  mockFetch.mockResolvedValue({ok: true});
  logBreadcrumb.mockClear();
  recordNonFatal.mockClear();
});

describe('UserConnectionProvider', () => {
  // Runs first, while NetworkStore has seen no NETWORK signal yet, so it
  // models a cold launch.
  it('flushes on the first online signal after launch and on every return from offline', async () => {
    const onReconnection = jest.fn();
    const stopListening = NetworkStore.onReconnection(onReconnection);
    const {unmount} = await renderProvider();

    // Boot: no offline->online edge happens, but the first online signal
    // still has to flush writes persisted by an earlier offline session.
    expect(await readNetwork()).toMatchObject({
      isOffline: false,
      networkStatus: ONLINE,
    });
    expect(onReconnection).toHaveBeenCalledTimes(1);

    await emitNetInfo(DISCONNECTED);
    expect(await readNetwork()).toMatchObject({
      isOffline: true,
      networkStatus: OFFLINE,
    });
    expect(NetworkStore.isOffline()).toBe(true);
    expect(onReconnection).toHaveBeenCalledTimes(1);

    await emitNetInfo(CONNECTED);
    expect(await readNetwork()).toMatchObject({
      isOffline: false,
      networkStatus: ONLINE,
    });
    expect(NetworkStore.isOffline()).toBe(false);
    expect(onReconnection).toHaveBeenCalledTimes(2);

    stopListening();
    unmount();
  });

  it('goes offline when the API probe fails even though NetInfo reports a network', async () => {
    // A VPN tunnel with nothing behind it keeps the OS path "satisfied".
    mockFetch.mockRejectedValue(new Error('timed out'));
    const {unmount} = await renderProvider();

    expect(await readNetwork()).toMatchObject({
      isOffline: true,
      networkStatus: OFFLINE,
    });
    expect(NetworkStore.isOffline()).toBe(true);

    unmount();
  });

  it('comes back online and flushes when a real request succeeds after a failed probe', async () => {
    mockFetch.mockRejectedValue(new Error('timed out'));
    const {unmount} = await renderProvider();
    expect(NetworkStore.isOffline()).toBe(true);
    const onReconnection = jest.fn();
    const stopListening = NetworkStore.onReconnection(onReconnection);

    await act(async () => {
      NetworkStore.reportSuccessfulResponse();
      await settle();
    });

    expect(await readNetwork()).toMatchObject({
      isOffline: false,
      networkStatus: ONLINE,
    });
    expect(onReconnection).toHaveBeenCalledTimes(1);

    stopListening();
    unmount();
  });

  it('stays offline while NetInfo reports no connection, whatever responses arrive', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue(DISCONNECTED);
    mockFetch.mockRejectedValue(new Error('Network request failed'));
    const {unmount} = await renderProvider();

    await act(async () => {
      NetworkStore.reportSuccessfulResponse();
      await settle();
    });

    expect(await readNetwork()).toMatchObject({
      isOffline: true,
      networkStatus: OFFLINE,
    });
    // Airplane mode is expected, so nothing is reported.
    expect(recordNonFatal).not.toHaveBeenCalled();

    unmount();
  });

  it('reports the reason and inputs once when offline with a network connected', async () => {
    mockFetch.mockRejectedValue(new Error('timed out'));
    const {unmount} = await renderProvider();

    // A second offline spell in the same launch.
    await act(async () => {
      NetworkStore.reportSuccessfulResponse();
      await settle();
    });
    await emitNetInfo({isConnected: true, isInternetReachable: false});

    expect(recordNonFatal).toHaveBeenCalledTimes(1);
    expect(recordNonFatal).toHaveBeenCalledWith(
      '[Network] Offline with a network connected',
      {
        networkReason: 'API reachability probe (initial)',
        networkIsConnected: true,
        networkIsInternetReachable: true,
        networkIsApiReachable: false,
      },
    );
    expect(logBreadcrumb).toHaveBeenLastCalledWith(
      expect.stringContaining('isInternetReachable=false'),
      expect.objectContaining({networkIsInternetReachable: false}),
    );

    unmount();
  });

  it('stays online on a network the OS has not validated once the probe passes there', async () => {
    const {unmount} = await renderProvider();
    expect(NetworkStore.isOffline()).toBe(false);
    const probesBefore = mockFetch.mock.calls.length;

    await emitNetInfo(UNVALIDATED);

    expect(mockFetch.mock.calls.length).toBeGreaterThan(probesBefore);
    expect(await readNetwork()).toMatchObject({
      isOffline: false,
      networkStatus: ONLINE,
    });
    expect(recordNonFatal).not.toHaveBeenCalled();

    unmount();
  });

  it('asks again when the network changes while a probe is in flight', async () => {
    const answerProbe: Array<(response: {ok: boolean}) => void> = [];
    mockFetch.mockImplementation(
      () =>
        new Promise(resolve => {
          answerProbe.push(resolve);
        }),
    );
    const {unmount} = await renderProvider();
    expect(answerProbe).toHaveLength(1);

    await emitNetInfo(UNVALIDATED);
    expect(answerProbe).toHaveLength(1);
    expect(NetworkStore.isOffline()).toBe(true);

    // The answer is about the previous network, so it doesn't count.
    await act(async () => {
      answerProbe[0]({ok: true});
      await settle();
    });
    expect(answerProbe).toHaveLength(2);
    expect(NetworkStore.isOffline()).toBe(true);

    await act(async () => {
      answerProbe[1]({ok: true});
      await settle();
    });
    expect(NetworkStore.isOffline()).toBe(false);
    expect(recordNonFatal).not.toHaveBeenCalled();

    unmount();
  });

  describe('when the probe hangs', () => {
    // Real timers must be back before Testing Library's own cleanup runs.
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('retries a timed-out probe at once and stays online when the retry answers', async () => {
      mockFetch.mockImplementationOnce(hang);
      const view = render(
        <UserConnectionProvider>{null}</UserConnectionProvider>,
      );
      await act(() => jest.advanceTimersByTimeAsync(0));
      expect(mockFetch).toHaveBeenCalledTimes(1);

      await act(() => jest.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS));

      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(NetworkStore.isOffline()).toBe(false);
      expect(recordNonFatal).not.toHaveBeenCalled();

      view.unmount();
    });

    it('goes offline only once the retry has timed out too', async () => {
      mockFetch.mockImplementation(hang);
      const view = render(
        <UserConnectionProvider>{null}</UserConnectionProvider>,
      );

      await act(() => jest.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS));
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(NetworkStore.isOffline()).toBe(false);

      await act(() => jest.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS));
      expect(NetworkStore.isOffline()).toBe(true);

      view.unmount();
    });

    it('keeps a probe that times out after a real response from taking the app offline', async () => {
      mockFetch.mockImplementation(hang);
      const view = render(
        <UserConnectionProvider>{null}</UserConnectionProvider>,
      );
      await act(() => jest.advanceTimersByTimeAsync(0));

      await act(async () => {
        NetworkStore.reportSuccessfulResponse();
        await jest.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS);
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(NetworkStore.isOffline()).toBe(false);

      view.unmount();
    });

    it('drops a pass from before a network change and reports only once a probe fails on the new one', async () => {
      const view = render(
        <UserConnectionProvider>{null}</UserConnectionProvider>,
      );
      await act(() => jest.advanceTimersByTimeAsync(0));
      expect(NetworkStore.isOffline()).toBe(false);

      mockFetch.mockImplementation(hang);
      await act(async () => {
        netInfoListener?.(UNVALIDATED as NetInfoState);
        await jest.advanceTimersByTimeAsync(0);
      });

      // Until a probe answers on this network, the OS's check decides, and
      // waiting for that answer is not worth a report.
      expect(NetworkStore.isOffline()).toBe(true);
      expect(recordNonFatal).not.toHaveBeenCalled();

      await act(() => jest.advanceTimersByTimeAsync(2 * PROBE_TIMEOUT_MS));

      expect(NetworkStore.isOffline()).toBe(true);
      expect(recordNonFatal).toHaveBeenCalledTimes(1);
      expect(recordNonFatal).toHaveBeenCalledWith(
        '[Network] Offline with a network connected',
        expect.objectContaining({
          networkIsConnected: true,
          networkIsInternetReachable: false,
          networkIsApiReachable: false,
        }),
      );

      view.unmount();
    });
  });
});
