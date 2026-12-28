import type GetPressLocationY from './types';

/**
 * On a phone a press is a touch, and a touch says where it landed in the view
 * it landed on. That is the pressed view itself only when nothing inside it
 * takes touches, so whoever needs the place keeps the pressable's children
 * out of the way (`pointerEvents: 'none'`).
 */
const getPressLocationY: GetPressLocationY = event => {
  if (!event || !('nativeEvent' in event)) {
    return undefined;
  }
  const {locationY} = event.nativeEvent;
  return typeof locationY === 'number' ? locationY : undefined;
};

export default getPressLocationY;
