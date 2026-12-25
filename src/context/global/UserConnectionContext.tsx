import type {ReactNode} from 'react';
import {createContext, useContext, useEffect, useMemo, useState} from 'react';
import {AppState} from 'react-native';
import type {NetInfoState} from '@react-native-community/netinfo';
import NetInfo from '@react-native-community/netinfo';
import isBoolean from 'lodash/isBoolean';
import type {ValueOf} from 'type-fest';
import * as ApiUtils from '@libs/ApiUtils';
import {KIROKU_DIRECT_PATHS} from '@libs/API/kirokuRoutes';
import FirebaseCrashlytics from '@libs/Firebase/FirebaseCrashlytics';
import getPlatform from '@libs/getPlatform';
import * as NetworkStore from '@libs/Network/NetworkStore';
import * as NetworkActions from '@userActions/Network';
import CONFIG from '@src/CONFIG';
import CONST from '@src/CONST';

type UserConnectionContextProps = {
  isOnline: boolean | undefined;
};

type Connectivity = {
  /** Whether the device should be treated as offline. */
  isOffline: boolean;

  /**
   * Whether connectivity has actually been resolved. On an iOS cold start the
   * first NetInfo state can carry `isConnected: null` ("not determined yet");
   * callers must keep rechecking until this is true, because if the OS state
   * never changes afterwards (e.g. the app was launched already in airplane
   * mode) NetInfo emits no further events and the app would stay latched on
   * whatever this first guess was.
   */
  isDetermined: boolean;

  /** The NETWORK.networkStatus value this state maps to. */
  networkStatus: ValueOf<typeof CONST.NETWORK.NETWORK_STATUS>;
};

/**
 * Map a NetInfo state (plus the app's own end-to-end API probe result) to the
 * app's connectivity model. Offline means any of: the OS reports no network
 * interface (`isConnected === false`), the app's own reachability probe proved
 * the API unreachable (`isApiReachable === false`), or the OS reports a network
 * without internet access (`isInternetReachable === false`, e.g. a captive
 * portal or dead wifi) and no probe has passed on it yet.
 *
 * The probe input exists because the OS signals alone are not sufficient in
 * either direction. A VPN tunnel with no internet behind it keeps utun
 * interfaces up even in airplane mode, so iOS reports the path as satisfied
 * and every request black-holes to its full timeout. And on Android,
 * `isInternetReachable` is the OS's own connectivity check of the network
 * (NET_CAPABILITY_VALIDATED), which lags behind every network change and
 * never passes on networks that block it, while Kiroku itself answers fine.
 *
 * So a passed probe or a successful API response (`isApiReachable === true`)
 * overrides `isInternetReachable === false`, but never a missing interface.
 * The provider drops a pass when the network changes, so it only speaks for
 * the network it ran on.
 * `null`/`undefined` inputs mean "not determined yet" and count as neither
 * online nor offline. Emulator/local dev is pinned online so the request
 * queue keeps flushing.
 */
function deriveConnectivity(
  state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>,
  isUsingEmulators: boolean,
  isApiReachable: boolean | null = null,
): Connectivity {
  if (isUsingEmulators) {
    return {
      isOffline: false,
      isDetermined: true,
      networkStatus: CONST.NETWORK.NETWORK_STATUS.ONLINE,
    };
  }
  const isOffline =
    state.isConnected === false ||
    isApiReachable === false ||
    (isApiReachable !== true && state.isInternetReachable === false);
  const isDetermined =
    isBoolean(state.isConnected) ||
    isBoolean(state.isInternetReachable) ||
    isBoolean(isApiReachable);
  let networkStatus;
  if (!isDetermined) {
    networkStatus = CONST.NETWORK.NETWORK_STATUS.UNKNOWN;
  } else {
    networkStatus = isOffline
      ? CONST.NETWORK.NETWORK_STATUS.OFFLINE
      : CONST.NETWORK.NETWORK_STATUS.ONLINE;
  }
  return {isOffline, isDetermined, networkStatus};
}

// How long to wait between NetInfo rechecks while the state is still
// undetermined, and how many times to try before settling for UNKNOWN (later
// NetInfo events and app-foreground rechecks can still resolve it).
const UNDETERMINED_RECHECK_DELAY_MS = 2000;
const UNDETERMINED_RECHECK_MAX_ATTEMPTS = 5;

// Probe cadence: while the last probe succeeded, re-verify on a slow cycle
// (the network can die under an open app without any NetInfo event, exactly
// the VPN black-hole case); after a failed probe, retry faster so recovery is
// picked up promptly. NetInfo state changes and app foregrounding also
// trigger an immediate probe, so these timers are only the fallback cadence.
const API_PROBE_VERIFY_INTERVAL_MS = 20 * 1000;
const API_PROBE_RETRY_DELAY_MS = 10 * 1000;

// How long a probe request may run before it counts as unreachable. Bounds
// how long a black-holed network can masquerade as online; deliberately
// tighter than the request pipeline's MAX_PENDING_TIME_MS (10s) because a
// healthz roundtrip is tiny and device QA found ~10s indicator lag too slow.
// A first failure is confirmed by a second attempt (see runProbe), so a black
// hole takes up to twice this to show.
// On Android the native side ends the probe a second earlier, so that OkHttp
// notices a dead connection (HealthProbeTimeout.kt). Keep this one longer.
const API_PROBE_TIMEOUT_MS = 6 * 1000;

// Non-fatal for the one case worth reading off a device: the app calls itself
// offline although the OS reports a connected network, and the probe failed on
// that network. Not sent for the moment after a network change when the OS
// hasn't validated the new network yet and no probe has answered.
const OFFLINE_WHILE_CONNECTED_REPORT =
  '[Network] Offline with a network connected';

/**
 * One end-to-end reachability check: GET the unauthenticated kiroku-api
 * health endpoint with a hard timeout. Only this proves the internet is
 * actually reachable on a path that matters to the app (it also covers
 * "internet up, Kiroku down"). Never rejects.
 *
 * Deliberately a plain `fetch` owned by the app: an earlier revision routed
 * this through `NetInfo.configure` instead, but on iOS that ships the whole
 * config object (including the `reachabilityTest` function) across the bridge
 * to the native module, which crashed release device builds at boot, and the
 * library probe is gated behind `useNativeReachability` on iOS anyway, so it
 * never ran. `cache: 'no-cache'` keeps a cached healthz response from
 * masquerading as live connectivity.
 *
 * getKirokuApiRoot() may still resolve to the prod root for a moment on
 * dev/adhoc builds (its environment lookup is async); prod healthz is a
 * valid, unauthenticated reachability target either way.
 */
async function probeApiReachability(): Promise<boolean> {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(
    () => controller.abort(),
    API_PROBE_TIMEOUT_MS,
  );
  try {
    const response = await fetch(
      `${ApiUtils.getKirokuApiRoot()}${KIROKU_DIRECT_PATHS.HEALTHZ}`,
      {
        method: 'GET',
        cache: 'no-cache',
        signal: controller.signal,
      },
    );
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutHandle);
  }
}

const UserConnectionContext = createContext<
  UserConnectionContextProps | undefined
>(undefined);

/** Fetch the useConnection context. If the context does not exist, throw an error.
 *
 * @example { isOnline } = useUserConnection(); // Returns a boolean
 */
const useUserConnection = (): UserConnectionContextProps => {
  const context = useContext(UserConnectionContext);
  if (!context) {
    throw new Error(
      'useUserConnection must be used within a UserConnectionProvider',
    );
  }
  return context;
};

type UserConnectionProviderProps = {
  children: ReactNode;
};

/** Provide a user connection context to the application
 *
 * Using a user connection listener, monitor the user connection status
 * and provide this information through a context provider.
 */
function UserConnectionProvider({children}: UserConnectionProviderProps) {
  const [isOnline, setIsOnline] = useState<boolean | undefined>(true);

  useEffect(() => {
    // Treat emulator/local dev as always online so the request queue keeps
    // flushing and dev builds aren't pinned offline. The API probe is also
    // skipped for local web, where requests can sit in "Pending" and aren't
    // a reliable offline signal.
    const isUsingEmulators = CONFIG.IS_USING_EMULATORS;
    const shouldProbeApi = !isUsingEmulators && !CONFIG.IS_USING_LOCAL_WEB;

    let recheckTimer: ReturnType<typeof setTimeout> | null = null;
    let recheckAttempts = 0;
    let lastIsOffline: boolean | null = null;
    let isUnmounted = false;
    let lastNetInfoState: Pick<
      NetInfoState,
      'isConnected' | 'isInternetReachable'
    > &
      Partial<Pick<NetInfoState, 'type'>> = {
      isConnected: null,
      isInternetReachable: null,
    };
    let isApiReachable: boolean | null = null;
    let probeTimer: ReturnType<typeof setTimeout> | null = null;
    let isProbeInFlight = false;
    let successfulResponseCount = 0;
    // Counts network changes, so a probe that was in flight across one can
    // tell its answer is about the previous network.
    let networkGeneration = 0;
    let lastBreadcrumb = '';
    let hasReportedOfflineWhileConnected = false;

    // The offline reason and the three inputs, kept in Crashlytics so an
    // unexplained offline banner can be traced: the log line in lib/Log never
    // leaves a release build. Records changes of the inputs, not only of the
    // verdict, to show what kept the app offline.
    const traceConnectivity = (isOffline: boolean, reason: string) => {
      const {isConnected, isInternetReachable} = lastNetInfoState;
      const state = `${isOffline ? 'offline' : 'online'} isConnected=${String(isConnected)} isInternetReachable=${String(isInternetReachable)} isApiReachable=${String(isApiReachable)}`;
      if (state === lastBreadcrumb) {
        return;
      }
      lastBreadcrumb = state;
      const attributes = {
        networkReason: reason,
        networkIsConnected: isConnected,
        networkIsInternetReachable: isInternetReachable,
        networkIsApiReachable: isApiReachable,
      };
      FirebaseCrashlytics.logBreadcrumb(
        `[Network] ${state} because: ${reason}`,
        attributes,
      );
      // Airplane mode and the like are expected and not reported, and so is
      // the wait for a probe after a network change. A breadcrumb only leaves
      // the device with a report, so send one, once per launch.
      if (
        isOffline &&
        isConnected === true &&
        isApiReachable === false &&
        !hasReportedOfflineWhileConnected
      ) {
        hasReportedOfflineWhileConnected = true;
        FirebaseCrashlytics.recordNonFatal(
          OFFLINE_WHILE_CONNECTED_REPORT,
          attributes,
        );
      }
    };

    // Mirror device connectivity into both the local context value (drives the
    // OfflineIndicator/UX) and the NETWORK Onyx key. The latter is what
    // NetworkStore.isOffline() and useNetwork() read, so populating it here is
    // what lets the request queue defer writes while offline and replay them on
    // reconnect. This is the only writer of the NETWORK key's connectivity
    // fields; a second one races it and can leave the app stuck offline
    // (#1094).
    const applyConnectivity = (state: NetInfoState | null, reason: string) => {
      if (isUnmounted) {
        return;
      }
      let isNetworkChange = false;
      if (state) {
        // A pass speaks only for the network it ran on. On another one, NetInfo
        // decides until a probe on it answers. A failure stays: offline until
        // a probe passes. The first determined state after launch is not a
        // change.
        isNetworkChange =
          isBoolean(lastNetInfoState.isConnected) &&
          (state.type !== lastNetInfoState.type ||
            state.isConnected !== lastNetInfoState.isConnected ||
            state.isInternetReachable !== lastNetInfoState.isInternetReachable);
        if (isNetworkChange) {
          networkGeneration += 1;
          if (isApiReachable === true) {
            isApiReachable = null;
          }
        }
        lastNetInfoState = state;
      }
      const {isOffline, isDetermined, networkStatus} = deriveConnectivity(
        lastNetInfoState,
        isUsingEmulators,
        isApiReachable,
      );
      setIsOnline(!isOffline);
      // Log only transitions so routine NetInfo chatter stays quiet but an
      // offline flip is always traceable on-device.
      NetworkActions.setIsOffline(
        isOffline,
        lastIsOffline === isOffline ? '' : reason,
      );
      lastIsOffline = isOffline;
      NetworkActions.setNetWorkStatus(networkStatus);
      traceConnectivity(isOffline, reason);
      if (isNetworkChange) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define
        runProbe('API reachability probe (network changed)');
      }

      // An undetermined state must not latch: if the OS never emits another
      // event (it won't when the app was launched with connectivity already in
      // its final state, e.g. cold-started in airplane mode), the app would
      // stay pinned on the boot-time guess. Recheck until NetInfo resolves.
      if (isDetermined) {
        recheckAttempts = 0;
        if (recheckTimer) {
          clearTimeout(recheckTimer);
          recheckTimer = null;
        }
        return;
      }
      if (
        recheckTimer ||
        recheckAttempts >= UNDETERMINED_RECHECK_MAX_ATTEMPTS
      ) {
        return;
      }
      recheckAttempts += 1;
      recheckTimer = setTimeout(() => {
        recheckTimer = null;
        NetInfo.refresh()
          .then(freshState => {
            applyConnectivity(
              freshState,
              'NetInfo recheck (undetermined state)',
            );
          })
          .catch(() => {});
      }, UNDETERMINED_RECHECK_DELAY_MS);
    };

    const scheduleNextProbe = () => {
      if (!shouldProbeApi || isUnmounted || probeTimer) {
        return;
      }
      probeTimer = setTimeout(
        () => {
          probeTimer = null;
          // eslint-disable-next-line @typescript-eslint/no-use-before-define
          runProbe('API reachability probe (periodic)');
        },
        isApiReachable === false
          ? API_PROBE_RETRY_DELAY_MS
          : API_PROBE_VERIFY_INTERVAL_MS,
      );
    };

    const runProbe = (reason: string) => {
      if (!shouldProbeApi || isUnmounted || isProbeInFlight) {
        return;
      }
      if (probeTimer) {
        clearTimeout(probeTimer);
        probeTimer = null;
      }
      isProbeInFlight = true;
      const responseCountAtStart = successfulResponseCount;
      const generationAtStart = networkGeneration;
      // A real response that arrived while the probe ran outranks its failure.
      const isOutranked = () =>
        successfulResponseCount !== responseCountAtStart;
      const isFromAnotherNetwork = () =>
        networkGeneration !== generationAtStart;
      probeApiReachability()
        .then(reachable => {
          // One slow healthz call is weak evidence (#1919). Before giving up an
          // API that wasn't known to be down, ask once more right away.
          if (
            reachable ||
            isApiReachable === false ||
            isUnmounted ||
            isOutranked() ||
            isFromAnotherNetwork()
          ) {
            return reachable;
          }
          return probeApiReachability();
        })
        .then(reachable => {
          isProbeInFlight = false;
          if (isUnmounted) {
            return;
          }
          // The network changed while this probe ran, so its answer is about
          // the previous one. Ask again on the current one.
          if (isFromAnotherNetwork()) {
            runProbe('API reachability probe (network changed)');
            return;
          }
          if (isApiReachable !== reachable && (reachable || !isOutranked())) {
            isApiReachable = reachable;
            applyConnectivity(null, reason);
          }
          scheduleNextProbe();
        });
    };

    // Any successful request proves what the probe is there to find out, so it
    // counts as a pass and outweighs `isInternetReachable === false`.
    // `isConnected === false` still wins in deriveConnectivity.
    const unsubscribeResponses = NetworkStore.onSuccessfulResponse(() => {
      successfulResponseCount += 1;
      if (!shouldProbeApi || isApiReachable === true) {
        return;
      }
      isApiReachable = true;
      applyConnectivity(null, 'successful API response');
    });

    // Subscribe to network state updates. Every OS-level transition is also a
    // good moment to re-verify end-to-end reachability.
    const unsubscribeNetInfo = NetInfo.addEventListener(state => {
      applyConnectivity(state, 'NetInfo state change event');
      runProbe('API reachability probe (NetInfo state change)');
    });

    // Check the initial network status
    NetInfo.fetch()
      .then(state => {
        applyConnectivity(state, 'NetInfo initial fetch');
      })
      .catch(() => {});
    runProbe('API reachability probe (initial)');

    // Re-evaluate on every return to the foreground: while backgrounded the
    // app can miss NetInfo events, and a state that "changed while we were not
    // looking" otherwise goes unnoticed until the next OS-level transition.
    const appStateSubscription = AppState.addEventListener(
      'change',
      nextAppState => {
        if (nextAppState !== 'active') {
          return;
        }
        NetInfo.refresh()
          .then(state => {
            applyConnectivity(state, 'NetInfo recheck (app foregrounded)');
          })
          .catch(() => {});
        runProbe('API reachability probe (app foregrounded)');
      },
    );

    // On web, NetInfo only listens for `navigator.connection` "change" events
    // where that API exists (Chromium), but Chromium fires window
    // "offline"/"online" when the network drops or returns, not "change".
    // Without these listeners a drop went unnoticed until the next periodic
    // probe (up to ~26s), and a return took up to ~10s, which also held back
    // the reconnect catch-up (see actions/Reconnect).
    const isWeb = getPlatform() === CONST.PLATFORM.WEB;
    const onBrowserConnectivityChange = () => {
      NetInfo.refresh()
        .then(state => {
          applyConnectivity(state, 'browser online/offline event');
        })
        .catch(() => {});
      runProbe('API reachability probe (browser online/offline event)');
    };
    if (isWeb) {
      window.addEventListener('online', onBrowserConnectivityChange);
      window.addEventListener('offline', onBrowserConnectivityChange);
    }

    return () => {
      isUnmounted = true;
      if (recheckTimer) {
        clearTimeout(recheckTimer);
      }
      if (probeTimer) {
        clearTimeout(probeTimer);
      }
      unsubscribeNetInfo();
      unsubscribeResponses();
      appStateSubscription.remove();
      if (isWeb) {
        window.removeEventListener('online', onBrowserConnectivityChange);
        window.removeEventListener('offline', onBrowserConnectivityChange);
      }
    };
  }, []);

  const value = useMemo(() => {
    return {isOnline};
  }, [isOnline]);

  return (
    <UserConnectionContext.Provider value={value}>
      {children}
    </UserConnectionContext.Provider>
  );
}

export {
  UserConnectionContext,
  useUserConnection,
  UserConnectionProvider,
  deriveConnectivity,
  API_PROBE_TIMEOUT_MS,
};
export type {UserConnectionContextProps};
