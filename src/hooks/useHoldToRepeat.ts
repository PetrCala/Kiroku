import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {GestureResponderEvent} from 'react-native';
import isPressOutside from '@libs/isPressOutside';

/** A press held this long starts to repeat, and then steps this often. */
const HOLD_DELAY_MS = 420;
const REPEAT_INTERVAL_MS = 110;
/** A press this soon after a hold ends is the hold's own release, not a tap. */
const PRESS_AFTER_HOLD_GUARD_MS = 250;

/**
 * Makes a button step once on a press and keep stepping while it is held.
 *
 * `onStep` may change on every render and usually does, since a step changes
 * the value the next one starts from: each repeat calls the latest one. It is
 * `undefined` when there is no further step, which ends the repeating.
 *
 * Spread `pressableProps` on the button and use `isDisabled` for its
 * `disabled`. A button that runs out of steps under a finger stays enabled
 * until the finger is off it. Disabled earlier, it would not hear the release
 * and would keep its pressed look.
 */
function useHoldToRepeat(
  onStep: (() => void) | undefined,
  size: {width: number; height: number},
) {
  const [isRepeating, setIsRepeating] = useState(false);
  const latestStep = useRef(onStep);
  const delayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeatTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasRepeated = useRef(false);
  const holdEndedAt = useRef(0);

  // Ahead of the next tick of the timer, which must not step from a value that
  // is no longer on screen.
  useLayoutEffect(() => {
    latestStep.current = onStep;
  }, [onStep]);

  const stopTimers = useCallback(() => {
    if (delayTimer.current) {
      clearTimeout(delayTimer.current);
      delayTimer.current = null;
    }
    if (repeatTimer.current) {
      clearInterval(repeatTimer.current);
      repeatTimer.current = null;
    }
  }, []);

  useEffect(() => stopTimers, [stopTimers]);

  const repeatStep = () => {
    if (!latestStep.current) {
      stopTimers();
      return;
    }
    latestStep.current();
  };

  const startHold = () => {
    stopTimers();
    hasRepeated.current = false;
    holdEndedAt.current = 0;
    delayTimer.current = setTimeout(() => {
      delayTimer.current = null;
      hasRepeated.current = true;
      setIsRepeating(true);
      repeatTimer.current = setInterval(repeatStep, REPEAT_INTERVAL_MS);
      repeatStep();
    }, HOLD_DELAY_MS);
  };

  const endHold = () => {
    stopTimers();
    setIsRepeating(false);
    if (hasRepeated.current) {
      holdEndedAt.current = Date.now();
    }
  };

  return {
    isDisabled: !onStep && !isRepeating,
    pressableProps: {
      onPress: () => {
        if (Date.now() - holdEndedAt.current < PRESS_AFTER_HOLD_GUARD_MS) {
          return;
        }
        onStep?.();
      },
      onPressIn: startHold,
      onPressOut: endHold,
      onPressMove: (event: GestureResponderEvent) => {
        if (isPressOutside(event, size)) {
          stopTimers();
        }
      },
      // The timers above do the stepping. A long press is declared so the
      // button knows its release is not a press, and so a browser opens no
      // context menu under the finger.
      onLongPress: () => {},
      delayLongPress: HOLD_DELAY_MS,
      delayPressIn: 0,
    },
  };
}

export default useHoldToRepeat;
export {HOLD_DELAY_MS, REPEAT_INTERVAL_MS};
