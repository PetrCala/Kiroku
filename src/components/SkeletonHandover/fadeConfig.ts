import {Easing, ReduceMotion} from 'react-native-reanimated';
import type {WithTimingConfig} from 'react-native-reanimated';

/**
 * How both layers of a hand-over fade. With Reduce Motion on, Reanimated would
 * skip the timing. Nothing moves here, so it runs all the same.
 */
const FADE_CONFIG: WithTimingConfig = {
  duration: 200,
  easing: Easing.out(Easing.ease),
  reduceMotion: ReduceMotion.Never,
};

export default FADE_CONFIG;
