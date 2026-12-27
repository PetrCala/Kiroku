import {useEffect, useReducer, useRef} from 'react';
import type {GestureResponderEvent} from 'react-native';
import {useReducedMotion} from 'react-native-reanimated';
import {
  canStepBack,
  fitWalk,
  getNextWalk,
  getReplayDelay,
  startWalk,
} from './recapWalk';
import type {
  RecapWalkAction,
  RecapWalkNight,
  RecapWalkState,
} from './recapWalk';

/** A screen that has just appeared takes no press on its way forward this long. */
const SETTLE_MS = 600;

/**
 * The replay can be tapped away this long after it began. The second tap of a
 * double tap on "Next" lands on it, and would skip it unseen.
 */
const SKIP_AFTER_MS = 300;

type RecapPressEvent = GestureResponderEvent | KeyboardEvent;

/** The second click of a double click, which the web counts and phones don't. */
function isRepeatedClick(event: RecapPressEvent | undefined): boolean {
  const source: unknown =
    event && 'nativeEvent' in event ? event.nativeEvent : event;
  const detail = (source as {detail?: unknown} | undefined)?.detail;
  return typeof detail === 'number' && detail > 1;
}

type RecapWalk = {
  walk: RecapWalkState;

  /** The way forward. All three ignore a press that came too soon to be meant. */
  goNext: (event?: RecapPressEvent) => void;
  jumpToSummary: (event?: RecapPressEvent) => void;
  skipReplay: (event?: RecapPressEvent) => void;

  /** One step back, at once. `false` when there is none, and the recap closes. */
  goBack: () => boolean;

  /**
   * Whether a press on a button that isn't the walk's own came too soon. For
   * "Save and end the session".
   */
  isTooSoon: (event?: RecapPressEvent) => boolean;

  /** Counts from now again. For the first screen, once the opening has landed. */
  settle: () => void;
};

/**
 * Where the user is in the recap, and the replay's timers. What each step means
 * is in `recapWalk`.
 */
function useRecapWalk(
  night: RecapWalkNight,
  initialStep: number,
  onStepChange: (step: number) => void,
): RecapWalk {
  const isReducedMotion = useReducedMotion();
  const [state, dispatch] = useReducer(
    (current: RecapWalkState, action: RecapWalkAction) =>
      getNextWalk(current, action, night),
    undefined,
    () => startWalk(night, initialStep),
  );
  const walk = fitWalk(state, night);
  const isPlaying = !!walk.playing;

  const delay = getReplayDelay(walk, night);
  useEffect(() => {
    if (delay === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => dispatch({type: 'play'}), delay);
    return () => clearTimeout(timer);
    // One timer for each group: two of them can have the same delay.
  }, [delay, walk.group]);

  const appearedAtRef = useRef(0);
  const settle = () => {
    appearedAtRef.current = Date.now();
  };
  useEffect(() => {
    appearedAtRef.current = Date.now();
  }, [walk.step, isPlaying]);

  const onStepChangeRef = useRef(onStepChange);
  useEffect(() => {
    onStepChangeRef.current = onStepChange;
  }, [onStepChange]);
  const reportedStepRef = useRef(walk.step);
  useEffect(() => {
    if (reportedStepRef.current === walk.step) {
      return;
    }
    reportedStepRef.current = walk.step;
    onStepChangeRef.current(walk.step);
  }, [walk.step]);

  const isTooSoon = (event?: RecapPressEvent) =>
    isRepeatedClick(event) || Date.now() - appearedAtRef.current < SETTLE_MS;

  return {
    walk,
    goNext: event => {
      if (isTooSoon(event)) {
        return;
      }
      dispatch({type: 'next', canPlay: !isReducedMotion});
    },
    jumpToSummary: event => {
      if (isTooSoon(event)) {
        return;
      }
      dispatch({type: 'jump'});
    },
    skipReplay: event => {
      if (
        isRepeatedClick(event) ||
        Date.now() - appearedAtRef.current < SKIP_AFTER_MS
      ) {
        return;
      }
      dispatch({type: 'skip'});
    },
    goBack: () => {
      if (!canStepBack(walk)) {
        return false;
      }
      dispatch({type: 'back'});
      return true;
    },
    isTooSoon,
    settle,
  };
}

export default useRecapWalk;
export {SETTLE_MS, SKIP_AFTER_MS};
export type {RecapPressEvent, RecapWalk};
