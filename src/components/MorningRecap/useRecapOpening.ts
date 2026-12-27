import {useEffect, useRef, useState} from 'react';
import type {SharedValue} from 'react-native-reanimated';
import {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';
import type {RecapNow, RecapPlan} from '@libs/MorningRecap';
import {
  CALM_OPENING_MS,
  getOpeningDawn,
  getOpeningSky,
  OPENING_MS,
} from './openingTimeline';

type UseRecapOpeningParams = {
  /** The night. Without one at the start there's nothing to open. */
  plan: RecapPlan | undefined;

  /** The time the recap was opened */
  now: RecapNow;

  /**
   * Whether the opening plays. Asked once, at the start: a recap that's picked
   * up again comes without it.
   */
  shouldPlay: boolean;

  /** Runs once, when the opening has landed on the first screen or was skipped */
  onLand?: () => void;
};

type RecapOpening = {
  /**
   * Milliseconds since the opening began. It runs evenly, on the UI thread,
   * and every frame of the opening is drawn from it there.
   */
  time: SharedValue<number>;

  /** How much of the morning sky shows, for `RecapBackdrop` */
  dawn: SharedValue<number>;

  /** Until it has landed. Then the recap is the first screen, and stays it. */
  isOpening: boolean;

  /** Reduced motion: the shorter opening, in which nothing moves */
  isReducedMotion: boolean;

  /** Lands it at once. Nothing happens once it has landed. */
  skip: () => void;
};

/**
 * The recap's opening: one clock that runs once, and what becomes of it. What
 * a frame looks like is in `openingTimeline`.
 */
function useRecapOpening({
  plan,
  now,
  shouldPlay,
  onLand,
}: UseRecapOpeningParams): RecapOpening {
  const isReducedMotion = useReducedMotion();
  const duration = isReducedMotion ? CALM_OPENING_MS : OPENING_MS;
  const [hasOpening] = useState(shouldPlay && !!plan);
  const [isOpening, setIsOpening] = useState(hasOpening);
  const time = useSharedValue(0);

  useEffect(() => {
    if (!isOpening) {
      return undefined;
    }
    const land = () => setIsOpening(false);
    time.set(
      withTiming(
        duration,
        // It's the opening's clock, so it runs with reduced motion too. What's
        // drawn from it then doesn't move.
        {duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never},
        // Also when something cut it short: the recap never stays unopened.
        () => {
          'worklet';

          scheduleOnRN(land);
        },
      ),
    );
    return () => cancelAnimation(time);
  }, [duration, isOpening, time]);

  const onLandRef = useRef(onLand);
  useEffect(() => {
    onLandRef.current = onLand;
  }, [onLand]);
  useEffect(() => {
    if (isOpening || !hasOpening) {
      return;
    }
    onLandRef.current?.();
  }, [hasOpening, isOpening]);

  const first = plan?.groups.at(0)?.from;
  const lineEnd = plan?.line.to;
  const sky =
    isOpening && first !== undefined && lineEnd !== undefined
      ? getOpeningSky(first, lineEnd, now.time, isReducedMotion)
      : undefined;
  const dawn = useDerivedValue(() =>
    sky ? getOpeningDawn(time.get(), sky) : 0,
  );

  return {
    time,
    dawn,
    isOpening,
    isReducedMotion,
    skip: () => {
      if (!isOpening) {
        return;
      }
      // The end of the clock is the first screen, for whatever still draws
      // from it in this frame.
      time.set(duration);
      setIsOpening(false);
    },
  };
}

export default useRecapOpening;
export type {RecapOpening, UseRecapOpeningParams};
