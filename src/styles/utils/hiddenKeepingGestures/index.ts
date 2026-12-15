import type HiddenKeepingGestures from './types';

/**
 * Hides a view that stays mounted and has drag gestures inside
 * (`GestureDetector`), so that they still work when it is shown again.
 * `display: none` does that everywhere but iOS, which has its own file.
 */
const hiddenKeepingGestures: HiddenKeepingGestures = {
  display: 'none',
};

export default hiddenKeepingGestures;
