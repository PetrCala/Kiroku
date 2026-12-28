import {BackHandler} from 'react-native';
import type AddInputListener from '@libs/addInputListener/types';

type Module = {default: AddInputListener};

describe('on web', () => {
  const onInput = jest.fn();
  let stop: () => void;

  const press = (key: string, options: KeyboardEventInit = {}) =>
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', {key, bubbles: true, ...options}),
    );

  beforeEach(() => {
    onInput.mockReset();
    // eslint-disable-next-line import/extensions -- without it the tests get the native file
    stop = jest
      .requireActual<Module>('@libs/addInputListener/index.ts')
      .default(onInput);
  });

  afterEach(() => stop());

  it.each(['a', 'Tab', 'Escape', 'ArrowDown', 'Enter'])('hears of %s', key => {
    press(key);
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  it('hears of a key that the page keeps to itself', () => {
    const swallow = (event: Event) => event.stopPropagation();
    document.body.addEventListener('keydown', swallow);
    press('a');
    document.body.removeEventListener('keydown', swallow);
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  it('hears of the wheel', () => {
    document.body.dispatchEvent(new Event('wheel', {bubbles: true}));
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  // They bring the window to the front, or are still held down from that.
  it.each<[string, string, KeyboardEventInit]>([
    ['Alt', 'Alt', {altKey: true}],
    ['Shift', 'Shift', {shiftKey: true}],
    ['Alt+Tab', 'Tab', {altKey: true}],
    ['Ctrl+Tab', 'Tab', {ctrlKey: true}],
    ['Cmd+1', '1', {metaKey: true}],
    ['a key that was already down', 'a', {repeat: true}],
  ])('ignores %s', (_name, key, options) => {
    press(key, options);
    expect(onInput).not.toHaveBeenCalled();
  });

  it('stops', () => {
    stop();
    press('a');
    document.body.dispatchEvent(new Event('wheel', {bubbles: true}));
    expect(onInput).not.toHaveBeenCalled();
  });
});

describe('on a phone', () => {
  it('hears of the back button and leaves it to the others', () => {
    const remove = jest.fn();
    const add = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockReturnValue({remove});
    const onInput = jest.fn();
    const stop = jest
      .requireActual<Module>('@libs/addInputListener')
      .default(onInput);

    expect(add).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    expect(add.mock.calls[0][1]()).toBe(false);
    expect(onInput).toHaveBeenCalledTimes(1);
    stop();
    expect(remove).toHaveBeenCalledTimes(1);
    add.mockRestore();
  });
});
