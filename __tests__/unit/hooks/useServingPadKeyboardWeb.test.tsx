/**
 * Escape on the web number pad. The pad closes when the key goes down, and a
 * modal closes when it comes up. So the pad keeps that release from the sheet
 * it is in, and only that one: a release it kept later would leave the user
 * pressing Escape on a sheet that doesn't answer.
 */
import {renderHook} from '@testing-library/react-native';
import type useServingPadKeyboardType from '@hooks/useServingPadKeyboard';

// The path with its extension: without it the tests get the native file.
const {default: useServingPadKeyboard} = jest.requireActual<{
  default: typeof useServingPadKeyboardType;
}>('../../../src/hooks/useServingPadKeyboard/index.ts');

// All the hook needs of a browser.
const page = new EventTarget();
const {window: realWindow, HTMLElement: realElement} = globalThis;
beforeAll(() => {
  Object.assign(globalThis, {window: page, HTMLElement: class {}});
});
afterAll(() => {
  Object.assign(globalThis, {window: realWindow, HTMLElement: realElement});
});

/** Sends a key to the page; whether anything but the pad got to hear it. */
function send(
  type: 'keydown' | 'keyup',
  key: string,
  {repeat = false}: {repeat?: boolean} = {},
): boolean {
  const event = Object.assign(new Event(type), {key, repeat});
  const stop = jest.spyOn(event, 'stopPropagation');
  page.dispatchEvent(event);
  return !stop.mock.calls.length;
}

/** The pad goes away as soon as it is done with, as it does in the app. */
function openPad() {
  const onDone = jest.fn();
  const onKey = jest.fn();
  const pad = renderHook(() =>
    useServingPadKeyboard({padRef: {current: null}, onKey, onDone}),
  );
  onDone.mockImplementation(() => pad.unmount());
  return {onDone, onKey};
}

it('keeps the whole press of an Escape that closes the pad, and no other', () => {
  const {onDone} = openPad();
  expect(send('keydown', 'Escape')).toBe(false);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(send('keyup', 'Escape')).toBe(false);

  expect(send('keydown', 'Escape')).toBe(true);
  expect(send('keyup', 'Escape')).toBe(true);
});

it('keeps the release of an Escape that is held, whatever else is pressed', () => {
  openPad();
  send('keydown', 'Escape');
  send('keydown', 'Escape', {repeat: true});
  send('keydown', '4');
  expect(send('keyup', '4')).toBe(true);
  expect(send('keyup', 'Escape')).toBe(false);
});

it.each([
  ['the window loses focus', () => page.dispatchEvent(new Event('blur'))],
  ['Escape is pressed anew', () => send('keydown', 'Escape')],
])('waits no longer for the release once %s', (_name, happen) => {
  openPad();
  send('keydown', 'Escape');
  happen();
  expect(send('keyup', 'Escape')).toBe(true);
});

it('waits for the new release when a pad that opened since is closed', () => {
  openPad();
  send('keydown', 'Escape');
  const {onDone} = openPad();
  send('keydown', 'Escape');
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(send('keyup', 'Escape')).toBe(false);
  expect(send('keyup', 'Escape')).toBe(true);
});
