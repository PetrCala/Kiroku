import {useCallback, useLayoutEffect, useRef} from 'react';

/** How long after the rows have moved a press is ignored, in milliseconds. */
const PAUSE = 400;

/**
 * For buttons in rows that come and go. A row that leaves puts the next one's
 * button under the finger, and a double tap would answer both. So a press isn't
 * taken right after the rows have moved. That's counted from the change and not
 * from the last press, because a row may also leave when the server answers, or
 * come just as somebody taps.
 *
 * @param order The keys of the rows on screen, top to bottom, as one string. Leave
 * out a row that's in the data but hidden (`isHiddenByPendingDelete`): it left the
 * screen when it was tapped, not when the server answers.
 * @returns Runs what it's given, unless the rows have only just moved
 */
function useSteadyPress(order: string): (onPress: () => void) => void {
  const lastOrderRef = useRef(order);
  const movedAtRef = useRef(-Infinity);

  // Before anybody can see the change, let alone press.
  useLayoutEffect(() => {
    if (lastOrderRef.current === order) {
      return;
    }
    lastOrderRef.current = order;
    movedAtRef.current = performance.now();
  }, [order]);

  return useCallback((onPress: () => void) => {
    if (performance.now() - movedAtRef.current < PAUSE) {
      return;
    }
    onPress();
  }, []);
}

export default useSteadyPress;
