import type HiddenKeepingGestures from './types';

/**
 * iOS takes the native views of a `display: none` subtree away and makes new
 * ones when it is shown again. react-native-gesture-handler 2.28 leaves its
 * recognizers on the old ones, so every `GestureDetector` in the subtree is
 * dead from then on, while taps go on working
 * (software-mansion/react-native-gesture-handler#3937, fixed in 2.31).
 *
 * So here the view keeps its native views. It leaves the layout and can be
 * neither seen nor touched. Whoever uses this also sets `aria-hidden`.
 */
const hiddenKeepingGestures: HiddenKeepingGestures = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  opacity: 0,
  pointerEvents: 'none',
};

export default hiddenKeepingGestures;
