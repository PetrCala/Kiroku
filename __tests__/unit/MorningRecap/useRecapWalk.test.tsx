/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/**
 * The timers of the walk: the replay's own, and the moment in which a screen
 * that has just appeared takes no press on its way forward.
 */
import {act, renderHook} from '@testing-library/react-native';
import type {GestureResponderEvent} from 'react-native';
import type * as Reanimated from 'react-native-reanimated';
import type {RecapWalkNight} from '@components/MorningRecap/recapWalk';
import useRecapWalk, {
  SETTLE_MS,
  SKIP_AFTER_MS,
} from '@components/MorningRecap/useRecapWalk';

let mockIsReducedMotion = false;
// The worklets' native part can't start in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<typeof Reanimated>('react-native-reanimated/mock'),
  useReducedMotion: () => mockIsReducedMotion,
}));

const NIGHT: RecapWalkNight = {groupCount: 5, questionGroups: [2, 4]};

const onStepChange = jest.fn();

function start(step = 0) {
  return renderHook(() => useRecapWalk(NIGHT, step, onStepChange)).result;
}

const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

/** A click as the web gives it, with how many there were in a row */
const click = (detail: number) =>
  ({nativeEvent: {detail}}) as unknown as GestureResponderEvent;

beforeEach(() => {
  jest.useFakeTimers();
  mockIsReducedMotion = false;
  onStepChange.mockReset();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useRecapWalk', () => {
  it('takes no press on the way forward right after a screen appears', () => {
    const walk = start();
    act(() => walk.current.goNext());
    act(() => walk.current.jumpToSummary());
    expect(walk.current.walk).toMatchObject({step: 0});
    expect(walk.current.walk.playing).toBeUndefined();
    expect(walk.current.isTooSoon()).toBe(true);

    wait(SETTLE_MS);
    expect(walk.current.isTooSoon()).toBe(false);
    act(() => walk.current.goNext());
    expect(walk.current.walk.playing).toBeDefined();
  });

  it('plays the night by itself, and tells the step only once it is there', () => {
    const walk = start();
    wait(SETTLE_MS);
    act(() => walk.current.goNext());
    wait(259);
    expect(walk.current.walk.group).toBe(0);
    wait(1);
    expect(walk.current.walk.group).toBe(1);
    wait(460);
    expect(walk.current.walk.group).toBe(2);
    expect(onStepChange).not.toHaveBeenCalled();
    wait(420);
    expect(walk.current.walk).toMatchObject({step: 1});
    expect(walk.current.walk.playing).toBeUndefined();
    expect(onStepChange.mock.calls).toEqual([[1]]);
    // The question has only just appeared.
    expect(walk.current.isTooSoon()).toBe(true);
  });

  it('ends the replay on a tap, but not on the second half of a double click', () => {
    const walk = start();
    wait(SETTLE_MS);
    act(() => walk.current.goNext(click(1)));
    act(() => walk.current.skipReplay(click(2)));
    expect(walk.current.walk.playing).toBeDefined();
    // A phone doesn't say that a tap was the second one.
    act(() => walk.current.skipReplay());
    expect(walk.current.walk.playing).toBeDefined();
    wait(SKIP_AFTER_MS);
    act(() => walk.current.skipReplay(click(2)));
    expect(walk.current.walk.playing).toBeDefined();
    act(() => walk.current.skipReplay(click(1)));
    expect(walk.current.walk).toMatchObject({step: 1});
    expect(walk.current.walk.playing).toBeUndefined();
    // The timer that was running changes nothing any more.
    wait(5000);
    expect(walk.current.walk.step).toBe(1);
  });

  it('never counts a double click as two', () => {
    const walk = start(2);
    wait(5000);
    act(() => walk.current.goNext(click(2)));
    expect(walk.current.walk.step).toBe(2);
    expect(walk.current.isTooSoon(click(2))).toBe(true);
  });

  it('goes back at once, and says when there is nowhere to go', () => {
    const walk = start(1);
    let didGoBack = false;
    act(() => {
      didGoBack = walk.current.goBack();
    });
    expect(didGoBack).toBe(true);
    expect(walk.current.walk.step).toBe(0);
    expect(onStepChange.mock.calls).toEqual([[0]]);
    act(() => {
      didGoBack = walk.current.goBack();
    });
    expect(didGoBack).toBe(false);
  });

  it('plays nothing with reduced motion', () => {
    mockIsReducedMotion = true;
    const walk = start();
    wait(SETTLE_MS);
    act(() => walk.current.goNext());
    expect(walk.current.walk).toMatchObject({step: 1, group: 2});
    expect(walk.current.walk.playing).toBeUndefined();
  });

  it('counts again once the opening has landed', () => {
    const walk = start();
    wait(1900);
    act(() => walk.current.settle());
    act(() => walk.current.goNext());
    expect(walk.current.walk.playing).toBeUndefined();
  });

  it('does not tell the step it was opened on', () => {
    start(2);
    wait(1000);
    expect(onStepChange).not.toHaveBeenCalled();
  });
});
