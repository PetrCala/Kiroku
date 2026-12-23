import type {ViewStyle} from 'react-native';
import {Easing} from 'react-native-reanimated';
import type {ValidKeyframeProps} from 'react-native-reanimated/lib/typescript/commonTypes';
import type {AnimationIn, AnimationOut} from './types';

// Shared by the worklet easing below and the web backdrop's CSS easing, so the
// backdrop and the content keep the same curve.
const EASING_CONTROL_POINTS = [0.76, 0.0, 0.24, 1.0] as const;

const easing = Easing.bezier(...EASING_CONTROL_POINTS).factory();

/**
 * @returns A function that takes a number between 0 and 1 and returns a ViewStyle object.
 */
function getModalInAnimationStyle(
  animationType: AnimationIn,
): (progress: number) => ViewStyle {
  switch (animationType) {
    case 'slideInRight':
      return progress => ({
        transform: [{translateX: `${100 * (1 - progress)}%`}],
      });
    case 'slideInUp':
      return progress => ({
        transform: [{translateY: `${100 * (1 - progress)}%`}],
      });
    case 'fadeIn':
      return progress => ({opacity: progress});
    default:
      throw new Error('Unknown animation type');
  }
}

/**
 * @param fadeOpacity - Opacity the faded view rests at, where 'fadeOut' starts.
 *   Content is opaque. Only the web backdrop, whose dim is its own opacity,
 *   passes a lower value.
 */
function getModalOutAnimation(
  animationType: AnimationOut,
  fadeOpacity = 1,
): ValidKeyframeProps {
  switch (animationType) {
    case 'slideOutRight':
      return {
        from: {transform: [{translateX: '0%'}]},
        to: {
          transform: [{translateX: '100%'}],
          easing,
        },
      };
    case 'slideOutDown':
      return {
        from: {transform: [{translateY: '0%'}]},
        to: {
          transform: [{translateY: '100%'}],
          easing,
        },
      };
    case 'fadeOut':
      return {
        from: {opacity: fadeOpacity},
        to: {
          opacity: 0,
          easing,
        },
      };
    default:
      throw new Error('Unknown animation type');
  }
}

export {
  getModalOutAnimation,
  getModalInAnimationStyle,
  easing,
  EASING_CONTROL_POINTS,
};
