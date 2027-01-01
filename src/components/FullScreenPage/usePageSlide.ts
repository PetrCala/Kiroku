import {useEffect} from 'react';
import type {SharedValue} from 'react-native-reanimated';
import {
  Easing,
  runOnJS,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import useWindowDimensions from '@hooks/useWindowDimensions';

/** The way up, and the way down again. With reduced motion there's neither. */
const SLIDE_MS = 300;

type PageSlideParams = {
  /** Whether it's on its way down */
  isLeaving: boolean;

  /** It has come all the way up. Keep it the same function, like `onGone` */
  onUp: () => void;

  /** It has gone all the way down */
  onGone: () => void;
};

/**
 * Slides a page over the app up as it mounts, and down again once it leaves.
 *
 * @returns How far down it is
 */
function usePageSlide({
  isLeaving,
  onUp,
  onGone,
}: PageSlideParams): SharedValue<number> {
  const {windowHeight} = useWindowDimensions();
  const slideY = useSharedValue(windowHeight);
  useEffect(() => {
    const onEnd = isLeaving ? onGone : onUp;
    slideY.set(
      withTiming(
        isLeaving ? windowHeight : 0,
        {
          duration: SLIDE_MS,
          easing: isLeaving
            ? Easing.in(Easing.cubic)
            : Easing.out(Easing.cubic),
        },
        isFinished => {
          'worklet';

          if (isFinished) {
            runOnJS(onEnd)();
          }
        },
      ),
    );
  }, [isLeaving, windowHeight, slideY, onUp, onGone]);
  return slideY;
}

export default usePageSlide;
