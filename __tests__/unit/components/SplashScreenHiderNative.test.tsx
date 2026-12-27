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
 *  - `BootSplash.getLogoLayout()` stands in for the native module saying where
 *    the Android splash draws its logo; on iOS it resolves with nothing.
 *  - `BootSplash.hide()` returns a promise the test resolves by hand, standing
 *    in for the 250ms native dissolve.
 *  - Driven with `react-test-renderer` rather than RNTL: RNTL's auto-cleanup
 *    awaits a `setImmediate`, which never fires under fake timers.
 *    `requestAnimationFrame` and Animated's frames run on jest's fake clock.
 */
import TestRenderer, {act} from 'react-test-renderer';
import React from 'react';
import {Platform, StyleSheet} from 'react-native';
import type {ImageStyle, StyleProp, ViewStyle} from 'react-native';
import BootSplash from '@libs/BootSplash';
import StartupMetrics from '@libs/StartupMetrics';

jest.mock('@libs/BootSplash', () => ({
  __esModule: true,
  default: {
    hide: jest.fn(),
    getLogoLayout: jest.fn(),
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
const mockedGetLogoLayout = jest.mocked(BootSplash.getLogoLayout);
const mockedMark = jest.mocked(StartupMetrics.mark);

// One frame on jest's fake clock, enough for a pending requestAnimationFrame.
const FRAME_MS = 20;
// Longer than the shrink-out (250ms).
const SHRINK_OUT_MS = 300;
// Longer than the release waits for a logo that isn't in place yet (500ms).
const LOGO_WAIT_MS = 600;

type Renderer = ReturnType<typeof TestRenderer.create>;
type LogoProps = {
  source?: {uri?: string};
  style?: StyleProp<ImageStyle>;
  onLoad?: () => void;
};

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

function findLogo(uri: string) {
  return renderer?.root.findAll(node => {
    const props = node.props as LogoProps;
    return props.source?.uri === uri && typeof props.onLoad === 'function';
  })[0];
}

/** The overlay logo's native "I am in my view" report. */
function reportLogoLoaded(uri = 'BootSplashLogo'): void {
  const logo = findLogo(uri);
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
  mockedGetLogoLayout.mockResolvedValue(undefined);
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
    reportLogoLoaded();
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
    reportLogoLoaded();
    update({shouldHideSplash: false, canDissolveNativeSplash: true});

    // Not in the same tick: the dissolve waits for the next frame.
    expect(mockedHide).not.toHaveBeenCalled();
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
  });

  it('dissolves when the logo reports after the gate already allows', () => {
    render({shouldHideSplash: false, canDissolveNativeSplash: true});
    reportLogoLoaded();
    expect(mockedHide).not.toHaveBeenCalled();
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
  });

  it('keeps the overlay up after the dissolve, until the gate opens', async () => {
    const onHide = jest.fn();
    render({shouldHideSplash: false, canDissolveNativeSplash: true, onHide});
    reportLogoLoaded();
    advance(FRAME_MS);
    await finishDissolve();

    advance(5000);
    expect(onHide).not.toHaveBeenCalled();
    expect(mockedMark).not.toHaveBeenCalled();
  });
});

describe('SplashScreenHider (native) on Android', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
  });

  it('draws the image of the native splash, where the native splash has it', async () => {
    mockedGetLogoLayout.mockResolvedValue({
      size: 288,
      offsetX: -3,
      offsetY: 24,
    });
    render({shouldHideSplash: false, canDissolveNativeSplash: true});
    await flushMicrotasks();

    const logo = findLogo('bootsplash_logo');
    expect(StyleSheet.flatten((logo?.props as LogoProps).style)).toEqual({
      width: 288,
      height: 288,
    });
    const holders = renderer?.root.findAll(node => {
      const style = StyleSheet.flatten(
        (node.props as {style?: StyleProp<ViewStyle>}).style,
      );
      return style?.left === -3 && style?.top === 24;
    });
    expect(holders?.length).toBeGreaterThan(0);

    reportLogoLoaded('bootsplash_logo');
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
  });

  it('shows no logo before the native side has said where it goes', () => {
    mockedGetLogoLayout.mockReturnValue(new Promise(() => {}));
    render({shouldHideSplash: false, canDissolveNativeSplash: true});
    advance(1000);

    expect(findLogo('bootsplash_logo')).toBeUndefined();
    expect(mockedHide).not.toHaveBeenCalled();
  });
});

describe('SplashScreenHider (native) release', () => {
  it('calls BootSplash.hide() once across the early dissolve and the release', async () => {
    const onHide = jest.fn();
    render({shouldHideSplash: false, canDissolveNativeSplash: true, onHide});
    reportLogoLoaded();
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
    reportLogoLoaded();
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
    reportLogoLoaded();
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
    reportLogoLoaded();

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
    reportLogoLoaded();

    update({shouldHideSplash: true, canDissolveNativeSplash: true, onHide});
    advance(FRAME_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);

    await finishDissolve();
    advance(SHRINK_OUT_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('waits for the logo when the gate opens before it is in place', () => {
    render({shouldHideSplash: true, canDissolveNativeSplash: true});
    expect(mockedMark).toHaveBeenCalledWith('splashHideStart');
    advance(FRAME_MS);
    expect(mockedHide).not.toHaveBeenCalled();

    reportLogoLoaded();
    advance(LOGO_WAIT_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
  });

  it('hides shortly after the release when the logo never reports', async () => {
    const onHide = jest.fn();
    render({shouldHideSplash: false, canDissolveNativeSplash: true, onHide});
    advance(5000);
    expect(mockedHide).not.toHaveBeenCalled();

    update({shouldHideSplash: true, canDissolveNativeSplash: true, onHide});
    expect(mockedHide).not.toHaveBeenCalled();
    advance(LOGO_WAIT_MS);
    expect(mockedHide).toHaveBeenCalledTimes(1);
    advance(5000);
    expect(onHide).not.toHaveBeenCalled();

    await finishDissolve();
    advance(SHRINK_OUT_MS);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending early dissolve when it unmounts', () => {
    render({shouldHideSplash: false, canDissolveNativeSplash: true});
    reportLogoLoaded();
    act(() => {
      renderer?.unmount();
    });
    renderer = undefined;

    advance(FRAME_MS);
    expect(mockedHide).not.toHaveBeenCalled();
  });
});
