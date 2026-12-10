/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/unbound-method -- references to mocked methods are read-only assertions, not call sites */

/**
 * The React half of the boot splash gate: the deadlines (3s auth data cap,
 * 14s stuck report, 15s force-hide), what gets alerted, and the boot timeline
 * recorded once the splash is gone. Gate ordering itself is covered by
 * BootGate.test.ts.
 *
 * `Log.alert` is the Crashlytics path: it mirrors each alert as a non-fatal
 * (covered by LogAlertCrashlytics.test.ts), so the assertions here are on the
 * alert and its flat snapshot.
 *
 * Driven with `react-test-renderer` rather than RNTL: RNTL's auto-cleanup
 * awaits a `setImmediate`, which never fires under fake timers.
 */
import TestRenderer, {act} from 'react-test-renderer';
import React, {useEffect} from 'react';
import {SplashScreenStateContextProvider} from '@context/global/SplashScreenStateContext';
import Log from '@libs/Log';
import StartupMetrics from '@libs/StartupMetrics';
import useBootGate from '@hooks/useBootGate';
import type {BootGate} from '@hooks/useBootGate';
import CONST from '@src/CONST';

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
    recordBootTimeline: jest.fn(),
  },
}));

const mockedAlert = jest.mocked(Log.alert);
const mockedRecordBootTimeline = jest.mocked(StartupMetrics.recordBootTimeline);
const mockedMark = jest.mocked(StartupMetrics.mark);

const AUTH_DATA_CAP_MS = CONST.BOOT_SPLASH_AUTH_DATA_TIMEOUT_MS;
const STUCK_MS = CONST.BOOT_SPLASH_STUCK_LOG_TIMEOUT_MS;
const FORCE_HIDE_MS = CONST.BOOT_SPLASH_FORCE_HIDE_TIMEOUT_MS;
const STUCK_MESSAGE = '[BootSplash] splash screen is still visible';
const FORCE_HIDE_MESSAGE =
  '[BootSplash] shouldHideSplash never became true, force-hiding splash';

let gate: BootGate | undefined;

function Harness() {
  const bootGate = useBootGate({
    getDiagnostics: () => ({updateRequired: false}),
  });
  useEffect(() => {
    gate = bootGate;
  });
  return null;
}

type Renderer = ReturnType<typeof TestRenderer.create>;

function renderHarness(): Renderer {
  let renderer = null as unknown as Renderer;
  act(() => {
    renderer = TestRenderer.create(
      <SplashScreenStateContextProvider>
        <Harness />
      </SplashScreenStateContextProvider>,
    );
  });
  return renderer;
}

function current(): BootGate {
  if (!gate) {
    throw new Error('gate not mounted');
  }
  return gate;
}

function advance(ms: number): void {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

function step(fn: (bootGate: BootGate) => void): void {
  act(() => {
    fn(current());
  });
}

function openSharedGates(): void {
  step(g => g.markReady('navigation'));
  step(g => g.markReady('theme'));
  step(g => g.markOnyxMigrated('completed'));
}

function markAuthData(): void {
  step(g => g.markReady('userData'));
  step(g => g.markReady('preferences'));
  step(g => g.markReady('coldStartRoute'));
}

describe('useBootGate', () => {
  let renderer: Renderer | undefined;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    gate = undefined;
  });

  afterEach(() => {
    act(() => {
      renderer?.unmount();
    });
    renderer = undefined;
    jest.useRealTimers();
  });

  it('opens on the gates alone on a healthy signed-in boot, quietly', () => {
    renderer = renderHarness();
    openSharedGates();
    step(g => g.markAuth(true));
    advance(400);
    expect(current().shouldHideSplash).toBe(false);

    markAuthData();
    expect(current().shouldHideSplash).toBe(true);
    expect(current().state.releasedBy).toBe('gates');
    expect(current().state.releasedAt).toBe(400);

    step(g => g.onSplashHidden());
    advance(FORCE_HIDE_MS * 2);
    expect(mockedAlert).not.toHaveBeenCalled();
  });

  it('lets the native splash dissolve on navigation and theme, ahead of the release', () => {
    renderer = renderHarness();
    expect(current().canDissolveNativeSplash).toBe(false);

    step(g => g.markReady('navigation'));
    expect(current().canDissolveNativeSplash).toBe(false);
    step(g => g.markReady('theme'));
    expect(current().canDissolveNativeSplash).toBe(true);
    // The gate itself is still closed: auth, the migration and the auth data
    // are all pending, so the overlay stays up.
    expect(current().shouldHideSplash).toBe(false);

    step(g => g.markOnyxMigrated('completed'));
    step(g => g.markAuth(true));
    advance(400);
    expect(current().canDissolveNativeSplash).toBe(true);
    expect(current().shouldHideSplash).toBe(false);

    markAuthData();
    expect(current().shouldHideSplash).toBe(true);
    expect(current().canDissolveNativeSplash).toBe(true);
  });

  describe('auth data cap', () => {
    it('releases a signed-in boot at 3s from mount, without reporting', () => {
      renderer = renderHarness();
      openSharedGates();
      advance(500);
      // Auth resolving late must not re-arm the cap: still 3s from mount.
      step(g => g.markAuth(true));
      step(g => g.markReady('userData'));

      advance(AUTH_DATA_CAP_MS - 501);
      expect(current().shouldHideSplash).toBe(false);

      advance(1);
      expect(current().shouldHideSplash).toBe(true);
      expect(current().state.releasedBy).toBe('authDataCap');
      expect(current().state.releasedAt).toBe(AUTH_DATA_CAP_MS);
      // The 3s release is a timeline fact now, not a Crashlytics non-fatal.
      expect(mockedAlert).not.toHaveBeenCalled();
    });

    it('cannot release the splash while auth is still pending', () => {
      renderer = renderHarness();
      openSharedGates();

      advance(AUTH_DATA_CAP_MS + 1000);
      expect(current().shouldHideSplash).toBe(false);

      step(g => g.markAuth(true));
      expect(current().shouldHideSplash).toBe(true);
      expect(current().state.releasedBy).toBe('authDataCap');
    });

    it('stays out of a signed-out boot', () => {
      renderer = renderHarness();
      openSharedGates();
      step(g => g.markAuth(false));
      expect(current().shouldHideSplash).toBe(true);
      expect(current().state.releasedBy).toBe('gates');
    });
  });

  describe('stuck report and force-hide', () => {
    it('reports the stuck splash at 14s, then force-hides at 15s', () => {
      renderer = renderHarness();
      step(g => g.markReady('theme'));

      advance(STUCK_MS - 1);
      expect(mockedAlert).not.toHaveBeenCalled();

      advance(1);
      expect(mockedAlert).toHaveBeenCalledTimes(1);
      expect(mockedAlert).toHaveBeenCalledWith(
        STUCK_MESSAGE,
        expect.objectContaining({
          // The 3s cap already waived the auth data inputs.
          pendingGates: 'navigation,auth,onyxMigrated',
          themeMs: 0,
          navigationMs: undefined,
          updateRequired: false,
          msSinceProcessStart: 4200,
          timeoutMs: STUCK_MS,
        }),
        false,
      );
      expect(current().shouldHideSplash).toBe(false);

      advance(FORCE_HIDE_MS - STUCK_MS - 1);
      expect(current().shouldHideSplash).toBe(false);

      advance(1);
      expect(current().shouldHideSplash).toBe(true);
      expect(current().state.releasedBy).toBe('forceHide');
      expect(mockedAlert).toHaveBeenCalledTimes(2);
      expect(mockedAlert).toHaveBeenLastCalledWith(
        FORCE_HIDE_MESSAGE,
        expect.objectContaining({timeoutMs: FORCE_HIDE_MS}),
        false,
      );
    });

    it('reports a hide that never finishes, but does not force-hide it', () => {
      renderer = renderHarness();
      openSharedGates();
      step(g => g.markAuth(false));
      expect(current().shouldHideSplash).toBe(true);

      // The hider never calls back (e.g. BootSplash.hide() hangs).
      advance(FORCE_HIDE_MS);
      expect(mockedAlert).toHaveBeenCalledTimes(1);
      expect(mockedAlert).toHaveBeenCalledWith(
        STUCK_MESSAGE,
        expect.objectContaining({pendingGates: 'none', releasedBy: 'gates'}),
        false,
      );
    });

    it('stands down once the splash is gone', () => {
      renderer = renderHarness();
      advance(1000);
      step(g => g.onSplashHidden());

      advance(FORCE_HIDE_MS * 2);
      expect(mockedAlert).not.toHaveBeenCalled();
    });

    it('clears every deadline on unmount', () => {
      renderer = renderHarness();
      act(() => {
        renderer?.unmount();
      });
      renderer = undefined;

      advance(FORCE_HIDE_MS * 2);
      expect(mockedAlert).not.toHaveBeenCalled();
    });
  });

  describe('boot timeline', () => {
    it('records one timeline when the splash is gone', () => {
      renderer = renderHarness();
      advance(100);
      openSharedGates();
      advance(200);
      step(g => g.markAuth(true));
      advance(300);
      markAuthData();
      advance(700);

      step(g => g.onSplashHidden());
      step(g => g.onSplashHidden());

      expect(mockedMark).toHaveBeenCalledWith('splashHidden');
      expect(mockedRecordBootTimeline).toHaveBeenCalledTimes(1);
      expect(mockedRecordBootTimeline).toHaveBeenCalledWith({
        readyAt: {
          navigation: 100,
          theme: 100,
          onyxMigrated: 100,
          auth: 300,
          userData: 600,
          preferences: 600,
          coldStartRoute: 600,
        },
        releasedAt: 600,
        releasedBy: 'gates',
        hiddenAt: 1300,
        signedIn: 'yes',
        migrationResult: 'completed',
        appStateAtMount: expect.any(String) as unknown,
        backgroundMs: 0,
        // 4200ms since process start at the hide, 1300ms of it after mount.
        mountMsSinceProcessStart: 2900,
      });
    });

    it('reads the time since process start at the hide, not at mount', () => {
      // iOS has no native launch marks yet when the gate mounts.
      const mockedGetMs = jest.mocked(StartupMetrics.getMsSinceProcessStart);
      renderer = renderHarness();
      expect(mockedGetMs).not.toHaveBeenCalled();

      advance(500);
      mockedGetMs.mockReturnValueOnce(900);
      step(g => g.onSplashHidden());

      expect(mockedRecordBootTimeline).toHaveBeenCalledWith(
        expect.objectContaining({hiddenAt: 500, mountMsSinceProcessStart: 400}),
      );
    });

    it('records no process start offset where the launch mark is missing', () => {
      jest
        .mocked(StartupMetrics.getMsSinceProcessStart)
        .mockReturnValueOnce(undefined);
      renderer = renderHarness();
      step(g => g.onSplashHidden());

      expect(mockedRecordBootTimeline).toHaveBeenCalledWith(
        expect.objectContaining({mountMsSinceProcessStart: undefined}),
      );
    });

    it('keeps the gates readable after the splash is gone', () => {
      renderer = renderHarness();
      step(g => g.onSplashHidden());
      expect(current().isReady('navigation')).toBe(false);

      step(g => g.markReady('navigation'));
      expect(current().isReady('navigation')).toBe(true);
    });
  });
});
