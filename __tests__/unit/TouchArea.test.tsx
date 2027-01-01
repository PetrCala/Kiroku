/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * An area that hears of every touch in it, and of what a screen reader presses
 * there without one (`TouchArea`, `useNoticePress`). What that does to the
 * screens that open by themselves over Home is in AuthScreensRecap.test.tsx and
 * in useNudge.test.tsx.
 */
import {
  fireEvent,
  render,
  screen,
  userEvent,
} from '@testing-library/react-native';
import React from 'react';
import {PressableWithoutFeedback} from '@components/Pressable';
import TouchArea from '@components/TouchArea';
import SCREEN_READERS from '../utils/screenReaders';

// The phone's own, and a pressable asks for it.
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));

/** Who heard of it, in order. */
const heard: string[] = [];
const noticeInApp = () => heard.push('app');
const noticeOnHome = () => heard.push('home');
const pressButton = () => {
  heard.push('button');
};
/** A pressable on Home that nobody presses. */
const renderOther = jest.fn();

const home = (
  <TouchArea onTouch={noticeOnHome}>
    <PressableWithoutFeedback
      accessibilityLabel="On Home"
      onPress={pressButton}
      testID="on-home"
    />
    <PressableWithoutFeedback accessibilityLabel="Other" testID="other">
      {() => {
        renderOther();
        return null;
      }}
    </PressableWithoutFeedback>
  </TouchArea>
);

function App() {
  return (
    <>
      <TouchArea onTouch={noticeInApp}>
        {home}
        <PressableWithoutFeedback
          accessibilityLabel="Elsewhere"
          onPress={pressButton}
          testID="elsewhere"
        />
      </TouchArea>
      <PressableWithoutFeedback
        accessibilityLabel="On a page"
        onPress={pressButton}
        testID="on-a-page"
      />
    </>
  );
}

beforeEach(() => {
  heard.length = 0;
  render(<App />);
  expect(renderOther).toHaveBeenCalled();
  renderOther.mockClear();
});

describe.each(SCREEN_READERS)('a press by %s', (_name, press) => {
  it('is heard once by every area around, the outermost first, and still counts', () => {
    press('on-home');
    expect(heard).toEqual(['app', 'home', 'button']);
  });

  it('is not heard by an area beside it', () => {
    press('elsewhere');
    expect(heard).toEqual(['app', 'button']);
  });

  it('is not heard from a page that is drawn over the areas', () => {
    press('on-a-page');
    expect(heard).toEqual(['button']);
  });

  it('renders nothing else that can be pressed', () => {
    press('on-home');
    expect(renderOther).not.toHaveBeenCalled();
  });
});

it('takes no touch, and hears of each as it begins', () => {
  // Only the area for Home is asked here. React Native asks the one around too.
  const ask = screen.getByTestId('on-home').parent;
  expect(ask && fireEvent(ask, 'startShouldSetResponderCapture')).toBe(false);
  expect(heard).toEqual(['home']);
});

it('has nothing more to do when a tap ends', async () => {
  await userEvent.press(screen.getByTestId('on-home'));
  expect(heard).toEqual(['button']);
  expect(renderOther).not.toHaveBeenCalled();
});

// Every pressable goes by the area's context, so that has to stay the same.
it('does not render what can be pressed in it when it renders itself', () => {
  screen.rerender(<App />);
  expect(renderOther).not.toHaveBeenCalled();
});

describe('in a browser, where every press ends in a click', () => {
  it.each([
    ['of a mouse is no news', 1, ['button']],
    ['from the keyboard is', 0, ['app', 'home', 'button']],
  ])('one %s', (_name, detail, expected) => {
    fireEvent(screen.getByTestId('on-home'), 'click', {nativeEvent: {detail}});
    expect(heard).toEqual(expected);
  });
});
