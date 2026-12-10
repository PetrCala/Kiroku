import NetInfo from '@react-native-community/netinfo';
import throttle from 'lodash/throttle';
import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import AppStateMonitor from './AppStateMonitor';
import Log from './Log';

// Connectivity itself (the NETWORK key's `isOffline` and `networkStatus`) is
// detected and written by UserConnectionProvider, and only there: a second
// writer races it and can leave the app stuck offline (#1094). This module
// must not subscribe to or configure NetInfo. `NetInfo.configure` ships its
// `reachabilityTest` function across the bridge on iOS, which crashed release
// builds at boot, and it tears down every listener already added, the
// provider's included.

type NetworkStatus = ValueOf<typeof CONST.NETWORK.NETWORK_STATUS>;

// Callbacks to run when the realtime connection or auth comes back. A return
// from offline is announced separately, by NetworkStore.onReconnection.
let callbackID = 0;
const reconnectionCallbacks: Record<string, () => void> = {};

/**
 * Loop over all reconnection callbacks and fire each one. Throttled, so a
 * burst of triggers runs them once. They run on a later tick, outside the
 * caller's stack (a Pusher handler or a middleware promise chain).
 */
const triggerReconnectionCallbacks = throttle(
  (reason: string) => {
    setTimeout(() => {
      Log.info(
        `[NetworkConnection] Firing reconnection callbacks because ${reason}`,
      );
      Object.values(reconnectionCallbacks).forEach(callback => {
        callback();
      });
    }, 0);
  },
  5000,
  {trailing: false},
);

function listenForReconnect() {
  Log.info('[NetworkConnection] listenForReconnect called');

  AppStateMonitor.addBecameActiveListener(() => {
    triggerReconnectionCallbacks('app became active');
  });
}

/**
 * Register callback to fire when we reconnect
 * @returns unsubscribe method
 */
function onReconnect(callback: () => void): () => void {
  const currentID = callbackID;
  callbackID++;
  reconnectionCallbacks[currentID] = callback;
  return () => delete reconnectionCallbacks[currentID];
}

/**
 * Delete all queued reconnection callbacks
 */
function clearReconnectionCallbacks() {
  Object.keys(reconnectionCallbacks).forEach(
    key => delete reconnectionCallbacks[key],
  );
}

/**
 * Refresh NetInfo state. NetInfo hands the fresh state to every listener, so
 * UserConnectionProvider re-derives connectivity and re-probes the API.
 */
function recheckNetworkConnection() {
  Log.info('[NetworkConnection] recheck NetInfo');
  NetInfo.refresh();
}

export default {
  clearReconnectionCallbacks,
  listenForReconnect,
  onReconnect,
  triggerReconnectionCallbacks,
  recheckNetworkConnection,
};
export type {NetworkStatus};
