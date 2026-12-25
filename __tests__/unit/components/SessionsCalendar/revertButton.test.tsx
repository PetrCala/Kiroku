/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The button that takes the compact calendar back to the current month. It's
 * there on every other month, also while older months are being read, which
 * coming back to an old month sets off.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import {ActivityIndicator, StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import SessionsCalendarView from '@components/SessionsCalendar/SessionsCalendarView';
import {dateToDateData} from '@libs/DataHandling';

jest.mock('react-native-calendars', () => ({
  __esModule: true,
  Calendar: ({
    initialDate,
    renderHeader,
  }: {
    initialDate: string;
    renderHeader: (date: Date) => React.ReactNode;
  }) => renderHeader(new Date(`${initialDate}T00:00:00`)),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@libs/setCalendarLocale', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@components/SessionsCalendar/DayComponent', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@hooks/useLocalize', () => {
  const translate = (key: string) => key;
  return {__esModule: true, default: () => ({translate})};
});
jest.mock('@hooks/useThemePreference', () => ({
  __esModule: true,
  default: () => 'dark',
}));
jest.mock('@hooks/useToday', () => {
  const today = new Date(2026, 11, 25);
  return {__esModule: true, default: () => today};
});
jest.mock('react-native-gesture-handler', () => {
  const pan = {
    activeOffsetX: () => pan,
    failOffsetY: () => pan,
    onEnd: () => pan,
  };
  return {
    Gesture: {Pan: () => pan},
    GestureDetector: ({children}: {children: React.ReactNode}) => children,
  };
});
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  runOnJS: (callback: unknown) => callback,
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{Pressable: React.ElementType}>(
    'react-native',
  );
  return {__esModule: true, PressableWithFeedback: Pressable};
});
jest.mock('@components/Pressable/PressableWithFeedback', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));

const onJumpToCurrent = jest.fn();
const calendar = (month: Date, isFetchingOlderMonths: boolean) => (
  <SessionsCalendarView
    markedDates={{}}
    unitsMap={new Map()}
    visibleDate={dateToDateData(month)}
    onLeftArrowPress={() => undefined}
    onRightArrowPress={() => undefined}
    onJumpToCurrent={onJumpToCurrent}
    isFetchingOlderMonths={isFetchingOlderMonths}
  />
);
const DECEMBER = new Date(2026, 11, 25);
const MAY = new Date(2026, 4, 10);
const button = () =>
  screen.queryByLabelText('sessionsCalendar.jumpToCurrentMonth');
const spinners = () => screen.UNSAFE_queryAllByType(ActivityIndicator).length;

/** How see-through the button is, with everything it's in. */
function getOpacity(): number {
  let opacity = 1;
  for (let node = button(); node; node = node.parent) {
    const style = StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);
    opacity *= typeof style?.opacity === 'number' ? style.opacity : 1;
  }
  return opacity;
}

it('is there from the first frame, and stays while older months are read', () => {
  const {rerender} = render(calendar(DECEMBER, false));
  expect(button()).toBeNull();

  // Back on Home after scrolling the list to May.
  rerender(calendar(MAY, false));
  const shown = button();
  expect(shown).toBeTruthy();
  expect(getOpacity()).toBe(1);

  rerender(calendar(MAY, true));
  expect(spinners()).toBe(1);
  expect(button()).toBe(shown);
  expect(getOpacity()).toBe(1);

  rerender(calendar(MAY, false));
  expect(spinners()).toBe(0);
  expect(button()).toBe(shown);

  fireEvent.press(screen.getByLabelText('sessionsCalendar.jumpToCurrentMonth'));
  expect(onJumpToCurrent).toHaveBeenCalledTimes(1);
});

it("isn't there on the current month, where the spinner is alone", () => {
  render(calendar(DECEMBER, true));
  expect(button()).toBeNull();
  expect(spinners()).toBe(1);
});
