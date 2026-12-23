import {act, renderHook} from '@testing-library/react-native';
import type {LayoutChangeEvent} from 'react-native';
import Accessibility from '@libs/Accessibility';

function getHitSlop(width: number, height: number) {
  const {result} = renderHook(() => Accessibility.useAutoHitSlop());
  act(() => {
    const [, onLayout] = result.current;
    onLayout({
      nativeEvent: {layout: {x: 0, y: 0, width, height}},
    } as LayoutChangeEvent);
  });
  return result.current[0];
}

it('pads each direction by what that one lacks', () => {
  // A small button with a word on it: wide enough, and too low.
  expect(getHitSlop(90, 28)).toEqual({top: 8, bottom: 8, left: 0, right: 0});
  expect(getHitSlop(30, 60)).toEqual({top: 0, bottom: 0, left: 7, right: 7});
});

it('pads a round button the same all around', () => {
  expect(getHitSlop(28, 28)).toEqual({top: 8, bottom: 8, left: 8, right: 8});
});
