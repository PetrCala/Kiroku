import {useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';
import Log from '@libs/Log';
import StartupMetrics from '@libs/StartupMetrics';
import FirebaseCrashlytics from '@libs/Firebase/FirebaseCrashlytics';
import type {CrashlyticsAttributes} from '@libs/Firebase/FirebaseCrashlyticsTypes';
import CONST from '@src/CONST';

const ALERT_MESSAGE = '[BootSplash] auth data gate timed out, releasing splash';

type SplashGateSnapshot = CrashlyticsAttributes & {
  authenticationChecked: boolean;
  isAuthenticated: boolean;
};

type UseBootSplashAuthDataBackstopParams = {
  /** False once the boot splash is gone; the backstop never arms after that. */
  isSplashUp: boolean;
  isAuthDataReady: boolean;
  setIsAuthDataReady: (isReady: boolean) => void;
  getSplashGateSnapshot: () => SplashGateSnapshot;
};

/**
 * Backstop for the authenticated splash gate: releases `isAuthDataReady` after
 * `CONST.BOOT_SPLASH_AUTH_DATA_TIMEOUT_MS` no matter what, and reports the
 * release as a Crashlytics non-fatal when the boot was (or might still be)
 * signed in.
 *
 * Owned by Kiroku rather than AuthScreens: AuthScreens is lazy-loaded and
 * mounts only after `onAuthStateChanged` fires, so when its chunk-load or mount
 * loses the boot race the gate's only other setter never runs and the splash is
 * pinned. Arming here makes the release independent of AuthScreens. The 15s
 * SplashScreenHider net remains the last resort.
 *
 * Armed from first render, not from auth. Waiting for auth restarted the 3s
 * budget after `onAuthStateChanged` resolved, so a degraded network pushed the
 * real cap out to (auth latency + 3s). The snapshot is read through a ref so a
 * gate change never tears down and re-arms the pending timer.
 *
 * Boot only: AuthScreens resets `isAuthDataReady` to false when it unmounts on
 * sign-out, and without the `isSplashUp` guard that re-armed the timer long
 * after the splash was gone, reporting a "timeout" for a splash nobody saw.
 */
function useBootSplashAuthDataBackstop({
  isSplashUp,
  isAuthDataReady,
  setIsAuthDataReady,
  getSplashGateSnapshot,
}: UseBootSplashAuthDataBackstopParams): void {
  const getSplashGateSnapshotRef = useRef(getSplashGateSnapshot);
  useEffect(() => {
    getSplashGateSnapshotRef.current = getSplashGateSnapshot;
  }, [getSplashGateSnapshot]);

  // AppState at mount, not at fire time: a launch that started in the
  // background (e.g. iOS prewarm) may well be active by the time the timer
  // fires, and the mount value is the one that explains a late fire.
  const [appStateAtMount] = useState(() => AppState.currentState);

  useEffect(() => {
    if (!isSplashUp || isAuthDataReady) {
      return undefined;
    }
    const armedAtWallMs = Date.now();
    const armedAtPerfMs = performance.now();
    const timeoutId = setTimeout(() => {
      const propsToLog = getSplashGateSnapshotRef.current();

      // Signed-out boot: `isAuthScreenReady` is already true via
      // `!isAuthenticated`, so the splash was never waiting on this gate and
      // releasing it changes nothing on screen. Release it anyway (a later
      // sign-in must not inherit a closed gate) but don't report it: it fires
      // on every signed-out boot and drowns out the real cases.
      if (propsToLog.authenticationChecked && !propsToLog.isAuthenticated) {
        setIsAuthDataReady(true);
        return;
      }

      // Reaching the backstop while signed in (or before auth resolved) means
      // the fast path lost the race and the home screen may paint without its
      // data. `pendingGate` says which half was slow: `auth` when
      // `onAuthStateChanged` hasn't fired yet, `data` when it has but the
      // user's RTDB data hasn't landed. A wall-clock elapsed far above the
      // monotonic one means the JS thread was suspended while the timer was
      // pending (e.g. an iOS prewarmed launch).
      const diagnostics = {
        pendingGate: propsToLog.authenticationChecked ? 'data' : 'auth',
        elapsedWallMs: Date.now() - armedAtWallMs,
        elapsedPerfMs: Math.round(performance.now() - armedAtPerfMs),
        msSinceProcessStart: StartupMetrics.getMsSinceProcessStart(),
        appStateAtMount,
        timeoutMs: CONST.BOOT_SPLASH_AUTH_DATA_TIMEOUT_MS,
      };
      Log.alert(ALERT_MESSAGE, {propsToLog, ...diagnostics}, false);
      FirebaseCrashlytics.recordNonFatal(ALERT_MESSAGE, {
        ...propsToLog,
        ...diagnostics,
      });
      setIsAuthDataReady(true);
    }, CONST.BOOT_SPLASH_AUTH_DATA_TIMEOUT_MS);
    return () => clearTimeout(timeoutId);
  }, [isSplashUp, isAuthDataReady, setIsAuthDataReady, appStateAtMount]);
}

export default useBootSplashAuthDataBackstop;
export type {SplashGateSnapshot};
