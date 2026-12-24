import type {GestureResponderEvent} from 'react-native';

/**
 * Whether a finger that went down on a button has moved off it, as far as
 * `onPressMove` has to find that out.
 */
type IsPressOutside = (
  event: GestureResponderEvent,
  size: {width: number; height: number},
) => boolean;

export default IsPressOutside;
