/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/**
 * The opening's clock: that it runs once for as long as it should, lands on
 * its own or at a tap, and says so once.
 */
import {act, renderHook} from '@testing-library/react-native';
import type * as Reanimated from 'react-native-reanimated';
import useRecapOpening from '@components/MorningRecap/useRecapOpening';
import type {UseRecapOpeningParams} from '@components/MorningRecap/useRecapOpening';
import {planRecap} from '@libs/MorningRecap';
import {SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

/** What the hook hands `withTiming`, as far as it's looked at here. */
type TimingConfig = {
  duration: number;
  easing: (progress: number) => number;
  reduceMotion: string;
};

type Timing = {
  toValue: number;
  config: TimingConfig;
  callback: (isFinished: boolean) => void;
};

let mockIsReducedMotion = false;
let mockTimings: Timing[] = [];

// The worklets' native part can't start in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
// The clock stays at its start until the test says the animation is over.
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<typeof Reanimated>('react-native-reanimated/mock'),
  useReducedMotion: () => mockIsReducedMotion,
  withTiming: (
    toValue: number,
    config: TimingConfig,
    callback: (isFinished: boolean) => void,
  ) => {
    mockTimings.push({toValue, config, callback});
    return 0;
  },
}));

const {night, now} = SAMPLE_NIGHTS.fiveDrinks;
const plan = planRecap(night, undefined);
const onLand = jest.fn();

function open(params: Partial<UseRecapOpeningParams> = {}) {
  return renderHook(() =>
    useRecapOpening({plan, now, shouldPlay: true, onLand, ...params}),
  ).result;
}

/** The animation's end, as the UI thread reports it. */
async function finish(isFinished = true) {
  await act(async () => {
    mockTimings.at(-1)?.callback(isFinished);
    await Promise.resolve();
  });
}

beforeEach(() => {
  mockIsReducedMotion = false;
  mockTimings = [];
  onLand.mockReset();
});

describe('useRecapOpening', () => {
  it('runs evenly for 1.9 seconds and lands', async () => {
    const opening = open();
    expect(opening.current.isOpening).toBe(true);
    expect(opening.current.time.get()).toBe(0);
    expect(opening.current.dawn.get()).toBe(1);
    expect(mockTimings).toHaveLength(1);
    expect(mockTimings[0].toValue).toBe(1900);
    expect(mockTimings[0].config.duration).toBe(1900);
    expect(mockTimings[0].config.easing(0.25)).toBe(0.25);
    expect(onLand).not.toHaveBeenCalled();

    await finish();
    expect(opening.current.isOpening).toBe(false);
    expect(opening.current.dawn.get()).toBe(0);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(mockTimings).toHaveLength(1);
  });

  it('takes 0.9 seconds with reduced motion, and still runs', async () => {
    mockIsReducedMotion = true;
    const opening = open();
    expect(opening.current).toMatchObject({
      isOpening: true,
      isReducedMotion: true,
    });
    expect(mockTimings[0].toValue).toBe(900);
    expect(mockTimings[0].config).toMatchObject({
      duration: 900,
      reduceMotion: 'never',
    });
    await finish();
    expect(opening.current.isOpening).toBe(false);
  });

  it('lands at once when skipped, and only once', async () => {
    const opening = open();
    act(() => opening.current.skip());
    expect(opening.current.isOpening).toBe(false);
    expect(onLand).toHaveBeenCalledTimes(1);

    // The animation that was cut short reports in, and a second tap comes.
    await finish(false);
    act(() => opening.current.skip());
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(mockTimings).toHaveLength(1);
  });

  it('lands when the animation is cut short by something else', async () => {
    const opening = open();
    await finish(false);
    expect(opening.current.isOpening).toBe(false);
    expect(onLand).toHaveBeenCalledTimes(1);
  });

  it('doesn’t play for a recap that’s picked up again', () => {
    const opening = open({shouldPlay: false});
    expect(opening.current.isOpening).toBe(false);
    expect(opening.current.dawn.get()).toBe(0);
    expect(mockTimings).toHaveLength(0);
    act(() => opening.current.skip());
    expect(onLand).not.toHaveBeenCalled();
  });

  it('doesn’t play without a night', () => {
    const opening = open({plan: undefined});
    expect(opening.current.isOpening).toBe(false);
    expect(mockTimings).toHaveLength(0);
  });
});
