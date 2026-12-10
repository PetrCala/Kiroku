import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {AppState} from 'react-native';
import type {BootGateActions} from '@context/global/BootGateContext';
import {useSplashScreenStateContext} from '@context/global/SplashScreenStateContext';
import {
  BOOT_DEADLINE,
  BOOT_GATES,
  bootGateReducer,
  buildBootTimeline,
  canDissolveNativeSplash,
  getInitialBootGateState,
  getPendingGates,
  isReady,
} from '@libs/BootGate';
import type {
  BootGateName,
  BootGateState,
  MigrationResult,
} from '@libs/BootGate';
import type {CrashlyticsAttributes} from '@libs/Firebase/FirebaseCrashlyticsTypes';
import Log from '@libs/Log';
import StartupMetrics from '@libs/StartupMetrics';
import CONST from '@src/CONST';

const STUCK_MESSAGE = '[BootSplash] splash screen is still visible';
const FORCE_HIDE_MESSAGE =
  '[BootSplash] shouldHideSplash never became true, force-hiding splash';

type UseBootGateParams = {
  /**
   * Context the gate doesn't own (modals, update flags) for the stuck-splash
   * report. Read only when that report fires, never on a healthy boot.
   */
  getDiagnostics: () => CrashlyticsAttributes;
};

type BootGate = BootGateActions & {
  state: BootGateState;
  /** True from the moment the gate opens; never flips back. */
  shouldHideSplash: boolean;
  /**
   * The native splash may dissolve onto the JS overlay, ahead of the release.
   * See `canDissolveNativeSplash` in `@libs/BootGate`.
   */
  canDissolveNativeSplash: boolean;
  isReady: (gate: BootGateName) => boolean;
  markAuth: (isSignedIn: boolean) => void;
  markOnyxMigrated: (result: MigrationResult) => void;
  /** Call once the splash is fully gone; records the boot timeline. */
  onSplashHidden: () => void;
  /** Stable `markReady`/`markNotReady` pair for BootGateContext. */
  contextValue: BootGateActions;
};

/**
 * Owns the boot splash gate: the gate state (see `@libs/BootGate` for what each
 * gate is and why it exists), the deadlines, the Crashlytics reports for a
 * stuck splash, and the boot timeline. Mount it once, in Kiroku.
 *
 * The reports are plain `Log.alert` calls: `Log.alert` mirrors every alert into
 * Crashlytics as a non-fatal with its flat parameters as custom keys, so the
 * snapshot has to stay flat and a direct `recordNonFatal` here would record
 * the event twice.
 *
 * Deadlines run on plain timers from mount and keep counting while the app is
 * in the background. Pausing them there was considered and rejected: on iOS a
 * prewarmed or push-woken process is suspended, so its timers already stop, and
 * where JS does keep running in the background nobody is looking at the
 * splash, so letting a deadline expire there costs nothing. Pausing during
 * `inactive` would be worse: iOS reports `inactive` with the splash on screen
 * (Control Center, an incoming call banner), so it would stretch a visible
 * splash past its cap. Background launches are instead labelled in the
 * timeline (`appStateAtMount`, `backgroundMs`) so they can be filtered out.
 */
function useBootGate({getDiagnostics}: UseBootGateParams): BootGate {
  const {splashScreenState, setSplashScreenState} =
    useSplashScreenStateContext();
  const isSplashUp = splashScreenState !== CONST.BOOT_SPLASH_STATE.HIDDEN;

  const [state, dispatch] = useReducer(
    bootGateReducer,
    undefined,
    getInitialBootGateState,
  );

  // Monotonic clock, zeroed at mount. Wall time would count a suspended
  // process's sleep as boot time.
  const [mountedAt] = useState(() => performance.now());
  const [appStateAtMount] = useState(() => AppState.currentState);
  const now = useCallback(
    () => Math.round(performance.now() - mountedAt),
    [mountedAt],
  );

  // Timers and the hide callback read the latest state through refs, so a gate
  // change never tears down and re-arms a pending deadline.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const getDiagnosticsRef = useRef(getDiagnostics);
  useEffect(() => {
    getDiagnosticsRef.current = getDiagnostics;
  }, [getDiagnostics]);

  // Background time while the splash is up. `since` is the clock reading when
  // the app last went to the background, or undefined while it isn't there.
  const backgroundRef = useRef<{ms: number; since: number | undefined}>({
    ms: 0,
    since: appStateAtMount === 'background' ? 0 : undefined,
  });
  const getBackgroundMs = useCallback((at: number) => {
    const {ms, since} = backgroundRef.current;
    return since === undefined ? ms : ms + (at - since);
  }, []);

  useEffect(() => {
    if (!isSplashUp) {
      return undefined;
    }
    const subscription = AppState.addEventListener('change', nextState => {
      const background = backgroundRef.current;
      if (nextState === 'background') {
        // Already counting: a repeat `background` event changes nothing.
        if (background.since !== undefined) {
          return;
        }
        background.since = now();
        return;
      }
      if (background.since !== undefined) {
        background.ms += now() - background.since;
        background.since = undefined;
      }
    });
    return () => subscription.remove();
  }, [isSplashUp, now]);

  const getSnapshot = useCallback(
    (timeoutMs: number): CrashlyticsAttributes => {
      const current = stateRef.current;
      const at = now();
      const readyAtKeys = Object.fromEntries(
        BOOT_GATES.map(gate => [`${gate}Ms`, current.readyAt[gate]]),
      );
      return {
        ...getDiagnosticsRef.current(),
        ...readyAtKeys,
        pendingGates: getPendingGates(current).join(',') || 'none',
        isSignedIn: current.isSignedIn,
        migrationResult: current.migrationResult,
        releasedBy: current.releasedBy,
        releasedAtMs: current.releasedAt,
        appStateAtMount,
        appState: AppState.currentState,
        backgroundMs: getBackgroundMs(at),
        msSinceProcessStart: StartupMetrics.getMsSinceProcessStart(),
        timeoutMs,
      };
    },
    [now, appStateAtMount, getBackgroundMs],
  );

  // The deadlines. Armed once, at mount, and cleared when the splash is gone.
  useEffect(() => {
    if (!isSplashUp) {
      return undefined;
    }

    // Stops waiting for the auth data inputs. Not reported anywhere: the boot
    // timeline records it as `releasedBy: authDataCap`.
    const authDataCap = setTimeout(() => {
      dispatch({
        type: 'deadline',
        deadline: BOOT_DEADLINE.AUTH_DATA_CAP,
        at: now(),
      });
    }, CONST.BOOT_SPLASH_AUTH_DATA_TIMEOUT_MS);

    // Still up this late means stuck: either a gate never resolved (see
    // `pendingGates`) or the gate opened but the hide itself never finished
    // (`releasedBy` set). Fires one second before the force-hide so it captures
    // the still-stuck state.
    const stuckLog = setTimeout(() => {
      const snapshot = getSnapshot(CONST.BOOT_SPLASH_STUCK_LOG_TIMEOUT_MS);
      Log.alert(STUCK_MESSAGE, snapshot, false);
    }, CONST.BOOT_SPLASH_STUCK_LOG_TIMEOUT_MS);

    // Last resort: open the gate whatever is pending. Pointless once the gate
    // is already open (the hide is running or hung), so it stays quiet then.
    const forceHide = setTimeout(() => {
      if (stateRef.current.releasedAt !== undefined) {
        return;
      }
      const snapshot = getSnapshot(CONST.BOOT_SPLASH_FORCE_HIDE_TIMEOUT_MS);
      Log.alert(FORCE_HIDE_MESSAGE, snapshot, false);
      dispatch({
        type: 'deadline',
        deadline: BOOT_DEADLINE.FORCE_HIDE,
        at: now(),
      });
    }, CONST.BOOT_SPLASH_FORCE_HIDE_TIMEOUT_MS);

    return () => {
      clearTimeout(authDataCap);
      clearTimeout(stuckLog);
      clearTimeout(forceHide);
    };
  }, [isSplashUp, now, getSnapshot]);

  const markReady = useCallback(
    (gate: BootGateName) => dispatch({type: 'markReady', gate, at: now()}),
    [now],
  );
  const markNotReady = useCallback(
    (gates: readonly BootGateName[]) => dispatch({type: 'markNotReady', gates}),
    [],
  );
  const markAuth = useCallback(
    (isSignedIn: boolean) =>
      dispatch({type: 'markAuth', isSignedIn, at: now()}),
    [now],
  );
  const markOnyxMigrated = useCallback(
    (result: MigrationResult) =>
      dispatch({type: 'markOnyxMigrated', result, at: now()}),
    [now],
  );

  const hasRecordedTimelineRef = useRef(false);
  const onSplashHidden = useCallback(() => {
    if (hasRecordedTimelineRef.current) {
      return;
    }
    hasRecordedTimelineRef.current = true;
    // The splash is off the screen now, which closes the cold-start window.
    StartupMetrics.mark('splashHidden');
    const at = now();
    // Worked out here rather than read at mount: iOS publishes the native
    // launch marks only once content has appeared, which is after the gate
    // mounts, so a read at mount always came back empty there.
    const msSinceProcessStart = StartupMetrics.getMsSinceProcessStart();
    dispatch({type: 'splashHidden', at});
    setSplashScreenState(CONST.BOOT_SPLASH_STATE.HIDDEN);
    StartupMetrics.recordBootTimeline(
      buildBootTimeline(stateRef.current, {
        hiddenAt: at,
        appStateAtMount,
        backgroundMs: getBackgroundMs(at),
        mountMsSinceProcessStart:
          msSinceProcessStart === undefined
            ? undefined
            : msSinceProcessStart - at,
      }),
    );
  }, [now, setSplashScreenState, appStateAtMount, getBackgroundMs]);

  const contextValue = useMemo(
    () => ({markReady, markNotReady}),
    [markReady, markNotReady],
  );

  const isGateReady = useCallback(
    (gate: BootGateName) => isReady(state, gate),
    [state],
  );

  return {
    state,
    shouldHideSplash: state.releasedAt !== undefined,
    canDissolveNativeSplash: canDissolveNativeSplash(state),
    isReady: isGateReady,
    markReady,
    markNotReady,
    markAuth,
    markOnyxMigrated,
    onSplashHidden,
    contextValue,
  };
}

export default useBootGate;
export type {BootGate};
