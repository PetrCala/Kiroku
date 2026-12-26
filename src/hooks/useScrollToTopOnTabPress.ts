import {useScrollToTop} from '@react-navigation/native';
import type {RefObject} from 'react';
import {useCallback, useEffect, useRef} from 'react';
import {useReducedMotion} from 'react-native-reanimated';

/** A list or a plain scroll view: each has one of the two. */
type Scrollable =
  | {
      scrollToOffset: (params: {offset: number; animated: boolean}) => void;
    }
  | {scrollTo: (params: {y: number; animated: boolean}) => void};

/**
 * Scrolls a tab's screen to its top when the user taps the tab they're already
 * on. Tapping it from another tab, or with a screen open over the tabs, doesn't.
 *
 * React Navigation's hook knows which tab that is. Given the list itself it
 * would always animate, so it gets a function that goes by the user's setting
 * for reduced motion.
 *
 * @param scrollableRef - May be empty, while the screen shows something else
 * @param onStart - Called before each of these scrolls
 * @returns the same scroll, for a button that does it too
 */
function useScrollToTopOnTabPress(
  scrollableRef: RefObject<Scrollable | null>,
  onStart?: () => void,
): () => void {
  const isReducedMotion = useReducedMotion();
  const scrollToTop = useCallback(() => {
    const scrollable = scrollableRef.current;
    if (!scrollable) {
      return;
    }
    onStart?.();
    const animated = !isReducedMotion;
    if ('scrollToOffset' in scrollable) {
      scrollable.scrollToOffset({offset: 0, animated});
      return;
    }
    scrollable.scrollTo({y: 0, animated});
  }, [scrollableRef, onStart, isReducedMotion]);

  const targetRef = useRef({scrollToTop});
  useEffect(() => {
    targetRef.current = {scrollToTop};
  }, [scrollToTop]);
  useScrollToTop(targetRef);

  return scrollToTop;
}

export default useScrollToTopOnTabPress;
