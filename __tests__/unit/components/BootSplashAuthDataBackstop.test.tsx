/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/unbound-method -- references to mocked methods are read-only assertions, not call sites */

/**
 * Coverage for the 3s authenticated splash-gate backstop that Kiroku.tsx owns.
 *
 * The backstop always releases `isAuthDataReady`, but it should only report a
 * Crashlytics non-fatal when the boot was (or might still be) signed in. A
 * signed-out boot never waits on this gate, so reporting it there was pure
 * noise. The harness below wires the hook the same way Kiroku does: a Firebase
 * `onAuthStateChanged` listener feeds `authenticationChecked` and
 * `isAuthenticated` into the gate snapshot.
 *
 * Driven with `react-test-renderer` rather than RNTL for the same reason as
 * SplashScreenHider.test.tsx: RNTL's auto-cleanup hangs under fake timers.
 */
import TestRenderer, {act} from 'react-test-renderer';
import React, {useCallback, useEffect, useState} from 'react';
import {useFirebase} from '@context/global/FirebaseContext';
import FirebaseCrashlytics from '@libs/Firebase/FirebaseCrashlytics';
import Log from '@libs/Log';
import useBootSplashAuthDataBackstop from '@hooks/useBootSplashAuthDataBackstop';
import CONST from '@src/CONST';

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: jest.fn(),
}));

jest.mock('@libs/Firebase/FirebaseCrashlytics', () => ({
  __esModule: true,
  default: {recordNonFatal: jest.fn()},
}));

jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    alert: jest.fn(),
    hmmm: jest.fn(),
  },
}));

jest.mock('@libs/StartupMetrics', () => ({
  __esModule: true,
  default: {
    init: jest.fn(),
    mark: jest.fn(),
    getMsSinceProcessStart: jest.fn(() => 4200),
  },
}));

type AuthListener = (user: {uid: string} | null) => void;

const mockedUseFirebase = jest.mocked(useFirebase);
const mockedRecordNonFatal = jest.mocked(FirebaseCrashlytics.recordNonFatal);
const mockedAlert = jest.mocked(Log.alert);

const TIMEOUT_MS = CONST.BOOT_SPLASH_AUTH_DATA_TIMEOUT_MS;

let authListener: AuthListener | undefined;
let markAuthDataReady: (() => void) | undefined;
let resetAuthDataReady: (() => void) | undefined;
let hideSplash: (() => void) | undefined;
let latestIsAuthDataReady = false;

/** Mirrors the slice of Kiroku that feeds the backstop. */
function Harness() {
  const {auth} = useFirebase();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authenticationChecked, setAuthenticationChecked] = useState(false);
  const [isAuthDataReady, setIsAuthDataReady] = useState(false);
  const [isSplashUp, setIsSplashUp] = useState(true);

  useEffect(
    () =>
      auth.onAuthStateChanged(user => {
        setIsAuthenticated(!!user);
        setAuthenticationChecked(true);
      }),
    [auth],
  );

  useEffect(() => {
    markAuthDataReady = () => setIsAuthDataReady(true);
    // What AuthScreens does when it unmounts on sign-out.
    resetAuthDataReady = () => setIsAuthDataReady(false);
    hideSplash = () => setIsSplashUp(false);
    latestIsAuthDataReady = isAuthDataReady;
  }, [isAuthDataReady]);

  const getSplashGateSnapshot = useCallback(
    () => ({authenticationChecked, isAuthenticated, isAuthDataReady}),
    [authenticationChecked, isAuthenticated, isAuthDataReady],
  );

  useBootSplashAuthDataBackstop({
    isSplashUp,
    isAuthDataReady,
    setIsAuthDataReady,
    getSplashGateSnapshot,
  });

  return null;
}

type Renderer = ReturnType<typeof TestRenderer.create>;

function renderHarness(): Renderer {
  let renderer = null as unknown as Renderer;
  act(() => {
    renderer = TestRenderer.create(<Harness />);
  });
  return renderer;
}

function advance(ms: number): void {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

function fireAuth(user: {uid: string} | null): void {
  act(() => {
    authListener?.(user);
  });
}

describe('useBootSplashAuthDataBackstop', () => {
  let renderer: Renderer | undefined;

  beforeEach(() => {
    jest.useFakeTimers();
    authListener = undefined;
    markAuthDataReady = undefined;
    resetAuthDataReady = undefined;
    hideSplash = undefined;
    latestIsAuthDataReady = false;
    mockedRecordNonFatal.mockClear();
    mockedAlert.mockClear();
    const auth = {
      onAuthStateChanged: (listener: AuthListener) => {
        authListener = listener;
        return () => {
          authListener = undefined;
        };
      },
    };
    mockedUseFirebase.mockReturnValue({
      auth,
    } as unknown as ReturnType<typeof useFirebase>);
  });

  afterEach(() => {
    act(() => {
      renderer?.unmount();
    });
    renderer = undefined;
    jest.useRealTimers();
  });

  it('reports a pending auth gate when the auth listener never fires', () => {
    renderer = renderHarness();

    advance(TIMEOUT_MS - 1);
    expect(mockedRecordNonFatal).not.toHaveBeenCalled();
    expect(latestIsAuthDataReady).toBe(false);

    advance(1);
    expect(mockedRecordNonFatal).toHaveBeenCalledTimes(1);
    expect(mockedRecordNonFatal).toHaveBeenCalledWith(
      '[BootSplash] auth data gate timed out, releasing splash',
      expect.objectContaining({
        pendingGate: 'auth',
        authenticationChecked: false,
        elapsedWallMs: TIMEOUT_MS,
        elapsedPerfMs: TIMEOUT_MS,
        msSinceProcessStart: 4200,
        appStateAtMount: expect.any(String) as unknown,
        timeoutMs: TIMEOUT_MS,
      }),
    );
    expect(mockedAlert).toHaveBeenCalledWith(
      '[BootSplash] auth data gate timed out, releasing splash',
      expect.objectContaining({pendingGate: 'auth'}),
      false,
    );
    expect(latestIsAuthDataReady).toBe(true);
  });

  it('releases the gate without reporting on a signed-out boot', () => {
    renderer = renderHarness();
    fireAuth(null);

    advance(TIMEOUT_MS);
    expect(mockedRecordNonFatal).not.toHaveBeenCalled();
    expect(mockedAlert).not.toHaveBeenCalled();
    expect(latestIsAuthDataReady).toBe(true);
  });

  it('reports a pending data gate when signed in and data never arrives', () => {
    renderer = renderHarness();
    advance(500);
    fireAuth({uid: 'test-user'});

    // Auth resolving must not re-arm the timer: it still fires at 3s from mount.
    advance(TIMEOUT_MS - 500);
    expect(mockedRecordNonFatal).toHaveBeenCalledTimes(1);
    expect(mockedRecordNonFatal).toHaveBeenCalledWith(
      '[BootSplash] auth data gate timed out, releasing splash',
      expect.objectContaining({
        pendingGate: 'data',
        authenticationChecked: true,
        isAuthenticated: true,
      }),
    );
    expect(latestIsAuthDataReady).toBe(true);
  });

  it('stays quiet when the data arrives before the timeout', () => {
    renderer = renderHarness();
    fireAuth({uid: 'test-user'});
    advance(1000);
    act(() => {
      markAuthDataReady?.();
    });

    advance(TIMEOUT_MS * 2);
    expect(mockedRecordNonFatal).not.toHaveBeenCalled();
    expect(mockedAlert).not.toHaveBeenCalled();
  });

  it('does not re-arm after the splash is gone, e.g. on sign-out', () => {
    renderer = renderHarness();
    fireAuth({uid: 'test-user'});
    act(() => {
      markAuthDataReady?.();
    });
    act(() => {
      hideSplash?.();
    });

    fireAuth(null);
    act(() => {
      resetAuthDataReady?.();
    });
    fireAuth({uid: 'test-user'});

    advance(TIMEOUT_MS * 2);
    expect(mockedRecordNonFatal).not.toHaveBeenCalled();
    expect(mockedAlert).not.toHaveBeenCalled();
    expect(latestIsAuthDataReady).toBe(false);
  });
});
