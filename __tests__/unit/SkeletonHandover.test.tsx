/**
 * A block going from its skeleton to its content: what is on screen before,
 * during and after the fade, and that the fade is left out when there was
 * nothing to fade from. The timing is held here, so that a test ends it.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet, View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {ReduceMotion} from 'react-native-reanimated';
import type {
  AnimationCallback,
  WithTimingConfig,
} from 'react-native-reanimated';
import SkeletonHandover from '@components/SkeletonHandover';
import HandoverContent from '@components/SkeletonHandover/HandoverContent';

type Timing = {
  to: number;
  config: WithTimingConfig;
  onEnd?: AnimationCallback;
};
const mockTimings: Timing[] = [];
const mockDelays: number[] = [];

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<Record<string, unknown>>(
    'react-native-reanimated/mock',
  ),
  withTiming: (
    to: number,
    config: WithTimingConfig,
    onEnd?: AnimationCallback,
  ) => {
    mockTimings.push({to, config, onEnd});
    return to;
  },
  withDelay: (delay: number, next: number) => {
    mockDelays.push(delay);
    return next;
  },
}));
jest.mock('@hooks/useThemeStyles', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- dictated by Node module shape
  __esModule: true,
  default: () => ({
    skeletonHandoverFading: {position: 'absolute'},
    pointerEventsNone: {pointerEvents: 'none'},
  }),
}));

const block = (isLoading: boolean) => (
  <SkeletonHandover
    isLoading={isLoading}
    skeleton={<View testID="skeleton" />}
    skeletonTestID="layer">
    <View testID="content" />
  </SkeletonHandover>
);

const hidden = {includeHiddenElements: true};
const isThere = (testID: string) => !!screen.queryByTestId(testID, hidden);
const getLayer = () => screen.getByTestId('layer', hidden);
const getLayerStyle = () =>
  StyleSheet.flatten(getLayer().props.style as StyleProp<ViewStyle>);

/** End the skeleton's fade, or have it cut off. */
const endFade = (isFinished = true) =>
  act(() => mockTimings.find(({to}) => to === 0)?.onEnd?.(isFinished));

beforeEach(() => {
  mockTimings.length = 0;
  mockDelays.length = 0;
});

describe('SkeletonHandover', () => {
  it('shows content that is ready at once, with no fade', () => {
    render(block(false));
    expect(isThere('content')).toBe(true);
    expect(isThere('skeleton')).toBe(false);

    screen.rerender(block(false));
    expect(mockTimings).toEqual([]);
  });

  it('shows only the skeleton while loading, in its own place', () => {
    render(block(true));
    expect(isThere('content')).toBe(false);
    expect(isThere('skeleton')).toBe(true);
    expect(getLayerStyle()?.position).toBeUndefined();
    expect(getLayer().props['aria-hidden']).toBe(false);
    expect(mockTimings).toEqual([]);
  });

  it('fades one into the other, with the skeleton on top and out of the way', () => {
    render(block(true));
    screen.rerender(block(false));

    expect(isThere('content')).toBe(true);
    expect(isThere('skeleton')).toBe(true);
    expect(getLayerStyle()).toMatchObject({
      position: 'absolute',
      pointerEvents: 'none',
    });
    expect(getLayer().props).toMatchObject({
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });
    expect(mockTimings.map(({to}) => to).sort()).toEqual([0, 1]);
    expect(mockDelays).toEqual([]);
    // Reduce Motion doesn't skip a fade: nothing moves.
    mockTimings.forEach(({config}) =>
      expect(config).toMatchObject({
        duration: 200,
        reduceMotion: ReduceMotion.Never,
      }),
    );
  });

  it('takes the skeleton away when the fade ends, and keeps the content', () => {
    render(block(true));
    screen.rerender(block(false));
    endFade();
    expect(isThere('skeleton')).toBe(false);
    expect(isThere('layer')).toBe(false);
    expect(isThere('content')).toBe(true);
  });

  it('goes back to the skeleton when it loads again', () => {
    render(block(true));
    screen.rerender(block(false));
    screen.rerender(block(true));
    // The fade that was cut off has no say any more.
    endFade(false);
    expect(isThere('skeleton')).toBe(true);
    expect(isThere('content')).toBe(false);
    expect(getLayerStyle()?.position).toBeUndefined();
  });
});

describe('a row that arrives in a list that is showing', () => {
  let mounts = 0;
  function Row() {
    React.useEffect(() => {
      mounts += 1;
    }, []);
    return <View testID="row" />;
  }
  const row = (arrivalDelay?: number) => (
    <HandoverContent phase="done" arrivalDelay={arrivalDelay}>
      <Row />
    </HandoverContent>
  );

  beforeEach(() => {
    mounts = 0;
  });

  it('fades in after its delay, with no skeleton to fade from', () => {
    render(row(80));
    expect(isThere('row')).toBe(true);
    expect(mockDelays).toEqual([80]);
    expect(mockTimings.map(({to}) => to)).toEqual([1]);
    expect(mockTimings[0].config).toMatchObject({
      duration: 200,
      reduceMotion: ReduceMotion.Never,
    });
  });

  it('fades in at once when it has nothing to wait for', () => {
    render(row(0));
    expect(isThere('row')).toBe(true);
    expect(mockDelays).toEqual([]);
    expect(mockTimings.map(({to}) => to)).toEqual([1]);
  });

  it('is not mounted again when it has arrived', () => {
    render(row(80));
    screen.rerender(row());
    expect(isThere('row')).toBe(true);
    expect(mounts).toBe(1);
  });

  it('is plain when it was there all along', () => {
    render(row());
    expect(isThere('row')).toBe(true);
    expect(mockTimings).toEqual([]);
    expect(mockDelays).toEqual([]);
  });
});
