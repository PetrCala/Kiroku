import type {GestureResponderEvent} from 'react-native';

/** What a pressable hands its `onPress`: a touch, a click, or a key press. */
type PressEvent = GestureResponderEvent | KeyboardEvent | undefined;

/**
 * How far down the pressed view a press landed, in points from its top.
 * `undefined` for a press that has no place, as one made with a key.
 */
type GetPressLocationY = (event: PressEvent) => number | undefined;

export type {PressEvent};
export default GetPressLocationY;
