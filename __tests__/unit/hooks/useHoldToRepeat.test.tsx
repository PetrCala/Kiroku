/**
 * What makes a held button repeat stop (`@hooks/useHoldToRepeat`): the finger
 * coming off, the last step, and the button going away under the finger. A
 * repeat that outlives its button would go on changing a serving nobody is
 * looking at. What a held button does to the serving is in
 * AddDrinkPanel.test.tsx.
 */
import {act, renderHook} from '@testing-library/react-native';
import useHoldToRepeat, {
  HOLD_DELAY_MS,
  REPEAT_INTERVAL_MS,
} from '@hooks/useHoldToRepeat';

const SIZE = {width: 44, height: 44};

const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

function renderButton(onStep: (() => void) | undefined) {
  return renderHook(
    (props: {onStep: (() => void) | undefined}) =>
      useHoldToRepeat(props.onStep, SIZE),
    {initialProps: {onStep}},
  );
}

describe('useHoldToRepeat', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('steps once on a tap', () => {
    const onStep = jest.fn();
    const {result} = renderButton(onStep);

    act(() => result.current.pressableProps.onPressIn());
    wait(100);
    act(() => {
      result.current.pressableProps.onPressOut();
      result.current.pressableProps.onPress();
    });
    wait(1000);

    expect(onStep).toHaveBeenCalledTimes(1);
  });

  it('repeats while held and stops on the release', () => {
    const onStep = jest.fn();
    const {result} = renderButton(onStep);

    act(() => result.current.pressableProps.onPressIn());
    wait(HOLD_DELAY_MS + 3 * REPEAT_INTERVAL_MS);
    expect(onStep).toHaveBeenCalledTimes(4);
    act(() => {
      result.current.pressableProps.onPressOut();
      result.current.pressableProps.onPress();
    });
    wait(1000);

    expect(onStep).toHaveBeenCalledTimes(4);
  });

  it('calls the step of the latest render', () => {
    const first = jest.fn();
    const second = jest.fn();
    const {result, rerender} = renderButton(first);

    act(() => result.current.pressableProps.onPressIn());
    wait(HOLD_DELAY_MS);
    rerender({onStep: second});
    wait(REPEAT_INTERVAL_MS);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('stops when there is no further step, and is disabled on the release', () => {
    const onStep = jest.fn();
    const {result, rerender} = renderButton(onStep);

    act(() => result.current.pressableProps.onPressIn());
    wait(HOLD_DELAY_MS);
    rerender({onStep: undefined});
    // Still under the finger, so it has to hear the release.
    expect(result.current.isDisabled).toBe(false);
    wait(5 * REPEAT_INTERVAL_MS);
    // A step the other way opens up while the finger rests: not a new hold.
    rerender({onStep});
    wait(5 * REPEAT_INTERVAL_MS);
    expect(onStep).toHaveBeenCalledTimes(1);

    rerender({onStep: undefined});
    act(() => result.current.pressableProps.onPressOut());
    expect(result.current.isDisabled).toBe(true);
  });

  it('stops when the button goes away', () => {
    const onStep = jest.fn();
    const {result, unmount} = renderButton(onStep);

    act(() => result.current.pressableProps.onPressIn());
    wait(HOLD_DELAY_MS);
    unmount();
    wait(1000);

    expect(onStep).toHaveBeenCalledTimes(1);
  });
});
