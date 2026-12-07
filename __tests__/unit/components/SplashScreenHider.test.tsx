/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/no-require-imports, global-require, import/extensions -- we load the web variant explicitly to defeat jest's native-platform resolution */
/* eslint-disable @typescript-eslint/unbound-method -- references to mocked methods are read-only assertions, not call sites */

/**
 * The web hider plays the splash out once `shouldHideSplash` flips, exactly
 * once. Deciding when (deadlines and the 15s force-hide net included) is the
 * boot gate's job; see useBootGate.test.tsx.
 *
 * Notes on the harness:
 *  - We require the web `index.tsx` explicitly: jest resolves the `@components`
 *    alias to `index.native.tsx` (which pulls in the untransformed expo-image),
 *    and the web variant is the one these tests cover.
 *  - We drive it with `react-test-renderer` rather than RNTL: RNTL's auto-cleanup
 *    `afterEach` awaits a `setImmediate`, which never fires while jest fake timers
 *    are installed, hanging the suite.
 */
import TestRenderer, {act} from 'react-test-renderer';
import React from 'react';
import BootSplash from '@libs/BootSplash';
import Log from '@libs/Log';
import CONST from '@src/CONST';

jest.mock('@libs/BootSplash', () => ({
  __esModule: true,
  default: {
    hide: jest.fn(() => Promise.resolve()),
    getVisibilityStatus: jest.fn(() => Promise.resolve('visible')),
  },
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

type HiderProps = {shouldHideSplash: boolean; onHide?: () => void};
const SplashScreenHider = (
  require('@components/SplashScreenHider/index.tsx') as {
    default: React.ComponentType<HiderProps>;
  }
).default;

const mockedHide = jest.mocked(BootSplash.hide);
const mockedAlert = jest.mocked(Log.alert);

const FORCE_HIDE_MS = CONST.BOOT_SPLASH_FORCE_HIDE_TIMEOUT_MS;

type Renderer = ReturnType<typeof TestRenderer.create>;

function renderHider(props: HiderProps): Renderer {
  let renderer = null as unknown as Renderer;
  act(() => {
    renderer = TestRenderer.create(
      <SplashScreenHider
        shouldHideSplash={props.shouldHideSplash}
        onHide={props.onHide}
      />,
    );
  });
  return renderer;
}

function advance(ms: number): void {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('SplashScreenHider', () => {
  it('waits for the gate and never hides on its own', () => {
    renderHider({shouldHideSplash: false});

    advance(FORCE_HIDE_MS * 2);
    expect(mockedHide).not.toHaveBeenCalled();
    expect(mockedAlert).not.toHaveBeenCalled();
  });
});

describe('SplashScreenHider primary path', () => {
  it('hides immediately when shouldHideSplash is true, and only once', () => {
    renderHider({shouldHideSplash: true});

    expect(mockedHide).toHaveBeenCalledTimes(1);

    advance(FORCE_HIDE_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
    expect(mockedAlert).not.toHaveBeenCalled();
  });

  it('hides once the gate flips from false to true', () => {
    const renderer = renderHider({shouldHideSplash: false});
    expect(mockedHide).not.toHaveBeenCalled();

    act(() => {
      renderer.update(<SplashScreenHider shouldHideSplash />);
    });
    expect(mockedHide).toHaveBeenCalledTimes(1);

    // Idempotent: re-rendering with the gate open cannot hide a second time.
    act(() => {
      renderer.update(<SplashScreenHider shouldHideSplash />);
    });
    advance(FORCE_HIDE_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
    expect(mockedAlert).not.toHaveBeenCalled();
  });

  it('invokes onHide after the splash finishes hiding', async () => {
    const onHide = jest.fn();
    renderHider({shouldHideSplash: true, onHide});

    // BootSplash.hide resolves on a microtask; flush it (microtasks are not faked).
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onHide).toHaveBeenCalledTimes(1);
  });
});
