/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/no-require-imports, global-require, import/extensions -- we load the native variant by its full file name so the test says which one it covers */
/* eslint-disable @typescript-eslint/unbound-method -- references to mocked methods are read-only assertions, not call sites */

/**
 * The native hider plays the splash out in two steps: the native splash
 * dissolves onto the JS overlay early (`canDissolveNativeSplash` plus the
 * overlay's logo in its native view), then the overlay plays its exit when the
 * gate opens (`shouldHideSplash`). These tests pin the order of the two and
 * that `BootSplash.hide()` runs exactly once whichever comes first.
 *
 * Notes on the harness:
 *  - `@components/ImageSVG` is mocked: the real one pulls in the untransformed
 *    expo-image. The mock renders a host element so the Android logo's
 *    `onDisplay` can be called.
 *  - `BootSplash.hide()` returns a promise the test resolves by hand, standing
 *    in for the 250ms native dissolve.
 *  - Driven with `react-test-renderer` rather than RNTL: RNTL's auto-cleanup
 *    awaits a `setImmediate`, which never fires under fake timers.
 *    `requestAnimationFrame` and Animated's frames run on jest's fake clock.
 */
import TestRenderer, {act} from 'react-test-renderer';
import React from 'react';
import {Platform} from 'react-native';
import BootSplash from '@libs/BootSplash';
import StartupMetrics from '@libs/StartupMetrics';

jest.mock('@libs/BootSplash', () => ({
  __esModule: true,
  default: {
    hide: jest.fn(),
    getVisibilityStatus: jest.fn(() => Promise.resolve('visible')),
  },
}));

jest.mock('@libs/StartupMetrics', () => ({
  __esModule: true,
  default: {
    init: jest.fn(),
    mark: jest.fn(),
    getMsSinceProcessStart: jest.fn(),
    recordBootTimeline: jest.fn(),
  },
}));

jest.mock('@libs/FeatureFlags', () => ({
  __esModule: true,
  isEnabled: jest.fn(() => false),
}));

jest.mock('@components/ImageSVG', () => {
  const {createElement} = jest.requireActual<typeof React>('react');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) =>
      createElement('MockImageSVG', props),
  };
});

jest.mock('@components/Icon/KirokuIcons', () => ({
  __esModule: true,
  LogoSplash: 'LogoSplash',
}));

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  // Only the key the hider reads.
  default: () => ({
    splashScreenHider: {
      backgroundColor: '#F5C400',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 20,
    },
  }),
}));

type HiderProps = {
  shouldHideSplash: boolean;
  canDissolveNativeSplash?: boolean;
  onHide?: () => void;
};
const SplashScreenHider = (
  require('@components/SplashScreenHider/index.native.tsx') as {
    default: React.ComponentType<HiderProps>;
  }
).default;

const mockedHide = jest.mocked(BootSplash.hide);
const mockedMark = jest.mocked(StartupMetrics.mark);

// One frame on jest's fake clock, enough for a pending requestAnimationFrame.
const FRAME_MS = 20;
// Longer than the shrink-out (250ms).
const SHRINK_OUT_MS = 300;

type Renderer = ReturnType<typeof TestRenderer.create>;
type LogoProps = {onLoad?: () => void; onDisplay?: () => void};

let renderer: Renderer | undefined;
let resolveDissolve: () => void = () => {};

function render(props: HiderProps): void {
  act(() => {
    renderer = TestRenderer.create(
      <SplashScreenHider
        shouldHideSplash={props.shouldHideSplash}
        canDissolveNativeSplash={props.canDissolveNativeSplash}
        onHide={props.onHide}
      />,
    );
  });
}

function update(props: HiderProps): void {
  act(() => {
    renderer?.update(
      <SplashScreenHider
        shouldHideSplash={props.shouldHideSplash}
        canDissolveNativeSplash={props.canDissolveNativeSplash}
        onHide={props.onHide}
      />,
    );
  });
}

function advance(ms: number): void {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

/** Lets promise callbacks run; microtasks are not on the fake clock. */
async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop -- each turn has to finish before the next
      await Promise.resolve();
    }
  });
}

/** The overlay logo's native "I am in my view" report: RN Image on iOS. */
function reportIosLogoLoaded(): void {
  const logo = renderer?.root.findAll(
    node =>
      (node.props as {source?: {uri?: string}}).source?.uri ===
        'BootSplashLogo' &&
      typeof (node.props as LogoProps).onLoad === 'function',
  )[0];
  if (!logo) {
    throw new Error('overlay logo not found');
  }
  act(() => {
    (logo.props as LogoProps).onLoad?.();
  });
}

async function finishDissolve(): Promise<void> {
  resolveDissolve();
  await flushMicrotasks();
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockedHide.mockImplementation(
    () =>
      new Promise<void>(resolve => {
        resolveDissolve = resolve;
      }),
  );
});

afterEach(() => {
  act(() => {
    renderer?.unmount();
  });
  renderer = undefined;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('SplashScreenHider (native) early dissolve', () => {
  it('keeps the native splash until the gate allows and the logo is in place', () => {
    render({shouldHideSplash: false, canDissolveNativeSplash: false});
    advance(1000);
    expect(mockedHide).not.toHaveBeenCalled();

    // The logo alone is not enough.
    reportIosLogoLoaded();
    advance(1000);
    expect(mockedHide).not.toHaveBeenCalled();
  });

  it('does not dissolve on the gate alone, before the logo reports', () => {
    render({shouldHideSplash: false, canDissolveNativeSplash: true});
    advance(1000);
    expect(mockedHide).not.toHaveBeenCalled();
  });

  it('dissolves one frame after both conditions hold', () => {
    render({shouldHideSplash: false, canDissolveNativeSplash: false});
    reportIosLogoLoaded();
    update({shouldHideSplash: false, canDissolveNativeSplash: true});

    // Not in the same tick: the dissolve waits for the next frame.
    expect(mockedHide).not.toHaveBeenCalled();
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
  });

  it('dissolves when the logo reports after the gate already allows', () => {
    render({shouldHideSplash: false, canDissolveNativeSplash: true});
    reportIosLogoLoaded();
    expect(mockedHide).not.toHaveBeenCalled();
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
  });

  it('keeps the overlay up after the dissolve, until the gate opens', async () => {
    const onHide = jest.fn();
    render({shouldHideSplash: false, canDissolveNativeSplash: true, onHide});
    reportIosLogoLoaded();
    advance(FRAME_MS);
    await finishDissolve();

    advance(5000);
    expect(onHide).not.toHaveBeenCalled();
    expect(mockedMark).not.toHaveBeenCalled();
  });

  it('uses the Android logo display event, not its load event', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    render({shouldHideSplash: false, canDissolveNativeSplash: true});

    const logo = renderer?.root.findAll(
      node => (node.type as unknown) === 'MockImageSVG',
    )[0];
    const logoProps = logo?.props as LogoProps | undefined;
    // expo-image's `onLoad` fires before the drawable is in the view.
    expect(logoProps?.onLoad).toBeUndefined();
    expect(logoProps?.onDisplay).toEqual(expect.any(Function));

    act(() => {
      logoProps?.onDisplay?.();
    });
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
  });
});

describe('SplashScreenHider (native) release', () => {
  it('calls BootSplash.hide() once across the early dissolve and the release', async () => {
    const onHide = jest.fn();
    render({shouldHideSplash: false, canDissolveNativeSplash: true, onHide});
    reportIosLogoLoaded();
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
    await finishDissolve();

    update({shouldHideSplash: true, canDissolveNativeSplash: true, onHide});
    await flushMicrotasks();
    advance(SHRINK_OUT_MS);

    expect(mockedHide).toHaveBeenCalledTimes(1);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('marks splashHideStart at the release, not at the dissolve', async () => {
    render({shouldHideSplash: false, canDissolveNativeSplash: true});
    reportIosLogoLoaded();
    advance(FRAME_MS);
    await finishDissolve();
    expect(mockedMark).not.toHaveBeenCalled();

    update({shouldHideSplash: true, canDissolveNativeSplash: true});
    expect(mockedMark).toHaveBeenCalledTimes(1);
    expect(mockedMark).toHaveBeenCalledWith('splashHideStart');
  });

  it('starts the exit only once the dissolve has finished', async () => {
    const onHide = jest.fn();
    render({shouldHideSplash: false, canDissolveNativeSplash: true, onHide});
    reportIosLogoLoaded();
    advance(FRAME_MS);

    // The gate opens while the dissolve is still running.
    update({shouldHideSplash: true, canDissolveNativeSplash: true, onHide});
    await flushMicrotasks();
    advance(5000);
    expect(onHide).not.toHaveBeenCalled();
    expect(mockedHide).toHaveBeenCalledTimes(1);

    await finishDissolve();
    // The shrink-out has to play before onHide.
    expect(onHide).not.toHaveBeenCalled();
    advance(SHRINK_OUT_MS);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('hides once when the gate opens before the early dissolve may start', async () => {
    const onHide = jest.fn();
    render({shouldHideSplash: false, canDissolveNativeSplash: false, onHide});
    reportIosLogoLoaded();

    update({shouldHideSplash: true, canDissolveNativeSplash: false, onHide});
    expect(mockedHide).toHaveBeenCalledTimes(1);
    expect(mockedMark).toHaveBeenCalledWith('splashHideStart');

    // The dissolve flag flipping afterwards must not hide a second time.
    update({shouldHideSplash: true, canDissolveNativeSplash: true, onHide});
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);

    await finishDissolve();
    advance(SHRINK_OUT_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('hides once when both flags flip in the same render', async () => {
    const onHide = jest.fn();
    render({shouldHideSplash: false, canDissolveNativeSplash: false, onHide});
    reportIosLogoLoaded();

    update({shouldHideSplash: true, canDissolveNativeSplash: true, onHide});
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);

    await finishDissolve();
    advance(SHRINK_OUT_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('falls back to dissolving at the release when the logo never reports', async () => {
    const onHide = jest.fn();
    render({shouldHideSplash: false, canDissolveNativeSplash: true, onHide});
    advance(5000);
    expect(mockedHide).not.toHaveBeenCalled();

    update({shouldHideSplash: true, canDissolveNativeSplash: true, onHide});
    expect(mockedHide).toHaveBeenCalledTimes(1);
    advance(5000);
    expect(onHide).not.toHaveBeenCalled();

    await finishDissolve();
    advance(SHRINK_OUT_MS);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending early dissolve when it unmounts', () => {
    render({shouldHideSplash: false, canDissolveNativeSplash: true});
    reportIosLogoLoaded();
    act(() => {
      renderer?.unmount();
    });
    renderer = undefined;

    advance(FRAME_MS);
    expect(mockedHide).not.toHaveBeenCalled();
  });
});
