/**
 * NetworkConnection no longer watches connectivity (UserConnectionProvider
 * does, and is the only NETWORK-key writer). What's left fans out the
 * "realtime or auth reconnected" signal and asks NetInfo to recheck.
 */
import NetInfo from '@react-native-community/netinfo';
import NetworkConnection from '@libs/NetworkConnection';

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

// The throttle window in triggerReconnectionCallbacks.
const THROTTLE_MS = 5000;

// Every subscription a test makes, so afterEach can remove them all.
const unsubscribers: Array<() => void> = [];
function subscribe(callback: () => void): () => void {
  const unsubscribe = NetworkConnection.onReconnect(callback);
  unsubscribers.push(unsubscribe);
  return unsubscribe;
}

describe('NetworkConnection', () => {
  // One fake clock for the whole file: reinstalling it jumps back to the real
  // time, which would leave the throttle window from an earlier test open.
  beforeAll(() => {
    jest.useFakeTimers();
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  afterEach(() => {
    unsubscribers.splice(0).forEach(unsubscribe => unsubscribe());
    // Let the throttle window lapse so each test starts unthrottled.
    jest.advanceTimersByTime(THROTTLE_MS);
  });

  it('runs every registered callback on the next tick', () => {
    const first = jest.fn();
    const second = jest.fn();
    subscribe(first);
    subscribe(second);

    NetworkConnection.triggerReconnectionCallbacks('test');
    expect(first).not.toHaveBeenCalled();

    jest.advanceTimersByTime(0);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('runs the callbacks once per 5 second window', () => {
    const callback = jest.fn();
    subscribe(callback);

    NetworkConnection.triggerReconnectionCallbacks('first');
    NetworkConnection.triggerReconnectionCallbacks('burst');
    jest.advanceTimersByTime(THROTTLE_MS - 1000);
    NetworkConnection.triggerReconnectionCallbacks('still in window');
    jest.advanceTimersByTime(0);
    expect(callback).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(1000);
    NetworkConnection.triggerReconnectionCallbacks('next window');
    jest.advanceTimersByTime(0);
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('stops running a callback once it unsubscribes', () => {
    const kept = jest.fn();
    const removed = jest.fn();
    subscribe(kept);
    const unsubscribe = subscribe(removed);
    unsubscribe();

    NetworkConnection.triggerReconnectionCallbacks('test');
    jest.advanceTimersByTime(0);
    expect(kept).toHaveBeenCalledTimes(1);
    expect(removed).not.toHaveBeenCalled();
  });

  it('refreshes NetInfo on a recheck', () => {
    // Clear only this mock: the guard below must still see import-time calls.
    (NetInfo.refresh as jest.Mock).mockClear();
    NetworkConnection.recheckNetworkConnection();
    expect(NetInfo.refresh).toHaveBeenCalledTimes(1);
  });

  // NetInfo.configure crashed iOS release builds at boot and drops every
  // listener already added; a second NetInfo listener here would race
  // UserConnectionProvider for the NETWORK key (#1094).
  it('never configures NetInfo or listens to it', () => {
    subscribe(jest.fn());
    NetworkConnection.triggerReconnectionCallbacks('test');
    jest.advanceTimersByTime(0);
    NetworkConnection.recheckNetworkConnection();

    expect(NetInfo.configure).not.toHaveBeenCalled();
    expect(NetInfo.addEventListener).not.toHaveBeenCalled();
  });
});
