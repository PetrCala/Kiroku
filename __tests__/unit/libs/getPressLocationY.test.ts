/**
 * Where a press landed in the pressed view, on a phone and in a browser. The
 * two get different events: a phone's touch carries `locationY`, a browser's
 * click doesn't (react-native-web calls `onPress` from the element's click),
 * so each has its own way to the same number.
 */
import type {GestureResponderEvent} from 'react-native';
import type GetPressLocationY from '@libs/getPressLocationY/types';

// By their full names, or the phones' one would be taken for both.
const {default: getPressLocationYInBrowser} = jest.requireActual<{
  default: GetPressLocationY;
}>('@libs/getPressLocationY/index.ts');
const {default: getPressLocationYOnPhone} = jest.requireActual<{
  default: GetPressLocationY;
}>('@libs/getPressLocationY/index.native.ts');

/** How far down the page the pressed element begins. */
const ELEMENT_TOP = 120;

/**
 * What a pressable hands `onPress` in a browser: React's event for a real
 * click on the pressed element, with the browser's own event inside it.
 */
function clickAt(clientY: number, init: MouseEventInit = {}) {
  const element = document.createElement('div');
  element.getBoundingClientRect = () =>
    ({top: ELEMENT_TOP, left: 0, width: 375, height: 400}) as DOMRect;
  const inside = document.createElement('img');
  element.appendChild(inside);
  document.body.appendChild(element);

  let pressEvent: GestureResponderEvent | undefined;
  element.addEventListener('click', nativeEvent => {
    pressEvent = {
      nativeEvent,
      currentTarget: nativeEvent.currentTarget,
      target: nativeEvent.target,
    } as unknown as GestureResponderEvent;
  });
  // The click lands on what is inside the element and comes up to it.
  inside.dispatchEvent(
    new window.MouseEvent('click', {
      bubbles: true,
      detail: 1,
      clientY,
      ...init,
    }),
  );
  element.remove();
  if (!pressEvent) {
    throw new Error('The click should have reached the element.');
  }
  return pressEvent;
}

/** What a pressable hands `onPress` on a phone. */
const touchAt = (locationY: number) =>
  ({
    nativeEvent: {locationY, pageY: locationY + ELEMENT_TOP},
  }) as GestureResponderEvent;

describe('in a browser', () => {
  it('gets a click that says nothing of its place in the view', () => {
    const {nativeEvent} = clickAt(450);

    expect(nativeEvent).toBeInstanceOf(window.MouseEvent);
    expect('locationY' in nativeEvent).toBe(false);
    // Which is why the phones' way finds no place in it.
    expect(getPressLocationYOnPhone(clickAt(450))).toBeUndefined();
  });

  it('works it out from where the click is and where the pressed element lies', () => {
    expect(getPressLocationYInBrowser(clickAt(450))).toBe(330);
    expect(getPressLocationYInBrowser(clickAt(ELEMENT_TOP))).toBe(0);
  });

  it('measures from the pressed element, not from what the click landed on inside it', () => {
    const event = clickAt(519);

    expect(event.target).not.toBe(event.currentTarget);
    expect(getPressLocationYInBrowser(event)).toBe(399);
  });

  it('has no place for a click made with a key', () => {
    // Enter or space on the focused element: a click with no pointer.
    expect(getPressLocationYInBrowser(clickAt(0, {detail: 0}))).toBeUndefined();
  });

  it('has no place for a key press, or for no event at all', () => {
    expect(
      getPressLocationYInBrowser(new window.KeyboardEvent('keydown')),
    ).toBeUndefined();
    expect(getPressLocationYInBrowser(undefined)).toBeUndefined();
  });

  it('has no place when the pressed element is not there to ask', () => {
    const event = {...clickAt(450), currentTarget: null};

    expect(
      getPressLocationYInBrowser(event as unknown as GestureResponderEvent),
    ).toBeUndefined();
  });
});

describe('on a phone', () => {
  it('is where the touch says it landed', () => {
    expect(getPressLocationYOnPhone(touchAt(330))).toBe(330);
    expect(getPressLocationYOnPhone(touchAt(0))).toBe(0);
  });

  it('has no place for a press without a touch', () => {
    expect(
      getPressLocationYOnPhone({
        nativeEvent: {},
      } as unknown as GestureResponderEvent),
    ).toBeUndefined();
    expect(
      getPressLocationYOnPhone(new window.KeyboardEvent('keydown')),
    ).toBeUndefined();
    expect(getPressLocationYOnPhone(undefined)).toBeUndefined();
  });
});
