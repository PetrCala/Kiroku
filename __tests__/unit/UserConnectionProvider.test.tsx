/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The healthz probe must not flip the app offline on its own while the API is
 * answering (#1919): a single failed probe retries once right away, and any
 * successful API response marks the API reachable again.
 */
import {act, render} from '@testing-library/react-native';
import {UserConnectionProvider} from '@context/global/UserConnectionContext';
import {markApiReachable} from '@libs/Network/ApiReachability';
import * as NetworkActions from '@userActions/Network';

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn(() => jest.fn()),
    fetch: jest.fn(() =>
      Promise.resolve({isConnected: true, isInternetReachable: true}),
    ),
    refresh: jest.fn(() =>
      Promise.resolve({isConnected: true, isInternetReachable: true}),
    ),
  },
}));

jest.mock('@libs/ApiUtils', () => ({
  getKirokuApiRoot: () => 'https://api.test',
}));

jest.mock('@userActions/Network', () => ({
  setIsOffline: jest.fn(),
  setNetWorkStatus: jest.fn(),
}));

const API_PROBE_TIMEOUT_MS = 6 * 1000;

const setIsOffline = NetworkActions.setIsOffline as jest.Mock;

/** A probe that never gets an answer, so only the probe timeout ends it. */
function hangingFetch(_url: string, init?: RequestInit): Promise<never> {
  return new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      reject(new Error('Aborted'));
    });
  });
}

function okFetch(): Promise<Pick<Response, 'ok' | 'status'>> {
  return Promise.resolve({ok: true, status: 200});
}

const fetchMock = jest.fn();

/** Advance the clock, letting the probe's promise chains settle in between. */
async function advance(ms = 0) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

function wentOffline(): boolean {
  return setIsOffline.mock.calls.some(([isOffline]) => isOffline === true);
}

describe('UserConnectionProvider API probe', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  afterEach(() => {
    // RNTL's own cleanup unmounts after this and hangs under fake timers.
    jest.useRealTimers();
  });

  it('retries a timed-out probe once right away and stays online when the retry succeeds', async () => {
    fetchMock.mockImplementationOnce(hangingFetch).mockImplementation(okFetch);

    render(<UserConnectionProvider>{null}</UserConnectionProvider>);
    await advance();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await advance(API_PROBE_TIMEOUT_MS);

    // The retry went out at once, not after the 10 s failure cadence.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(wentOffline()).toBe(false);
  });

  it('goes offline only after the retry fails too', async () => {
    fetchMock.mockImplementation(hangingFetch);

    render(<UserConnectionProvider>{null}</UserConnectionProvider>);
    await advance(API_PROBE_TIMEOUT_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(wentOffline()).toBe(false);

    await advance(API_PROBE_TIMEOUT_MS);
    expect(setIsOffline).toHaveBeenCalledWith(
      true,
      expect.stringContaining('timeout (after a retry)'),
    );
    expect(setIsOffline).toHaveBeenCalledWith(
      true,
      expect.stringContaining('isApiReachable=false'),
    );
  });

  it('comes back online on a successful API response after the probe flipped it offline', async () => {
    fetchMock.mockImplementation(hangingFetch);

    render(<UserConnectionProvider>{null}</UserConnectionProvider>);
    await advance(API_PROBE_TIMEOUT_MS);
    await advance(API_PROBE_TIMEOUT_MS);
    expect(wentOffline()).toBe(true);
    setIsOffline.mockClear();

    await act(async () => {
      markApiReachable();
      await Promise.resolve();
    });

    expect(setIsOffline).toHaveBeenLastCalledWith(
      false,
      expect.stringContaining('successful API response'),
    );
  });

  it('ignores a failed probe when the API answered a real request meanwhile', async () => {
    fetchMock.mockImplementation(hangingFetch);

    render(<UserConnectionProvider>{null}</UserConnectionProvider>);
    await advance();
    await act(async () => {
      markApiReachable();
      await Promise.resolve();
    });
    await advance(API_PROBE_TIMEOUT_MS);
    await advance(API_PROBE_TIMEOUT_MS);

    expect(wentOffline()).toBe(false);
  });
});
