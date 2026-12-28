import type GetPressLocationY from './types';

/**
 * On the web a press is the browser's click, whatever made it: a mouse, a
 * finger or a key. A click has no `locationY`. It says where it landed on the
 * screen, and the pressed element says where it lies.
 */
const getPressLocationY: GetPressLocationY = event => {
  if (!event || !('nativeEvent' in event)) {
    return undefined;
  }
  const click = event.nativeEvent as unknown as Partial<MouseEvent>;
  const pressed = event.currentTarget as unknown as Partial<Element> | null;
  // A click made with a key has no pointer behind it, and no place.
  if (
    click.detail === 0 ||
    typeof click.clientY !== 'number' ||
    typeof pressed?.getBoundingClientRect !== 'function'
  ) {
    return undefined;
  }
  return click.clientY - pressed.getBoundingClientRect().top;
};

export default getPressLocationY;
