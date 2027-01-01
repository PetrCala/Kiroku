/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * `shouldAllowRapidPresses`: on phones a pressable ignores presses until the one
 * before has been dealt with. A button where every tap is meant opts out.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import GenericPressable from '@components/Pressable/GenericPressable/BaseGenericPressable';

// A phone that is still busy with the press before.
const mockSingleExecution = jest.fn(() => () => {});
jest.mock('@hooks/useSingleExecution', () => ({
  __esModule: true,
  default: () => ({isExecuting: true, singleExecution: mockSingleExecution}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => () => ({})}),
}));
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));

const onPress = jest.fn();

beforeEach(() => jest.clearAllMocks());

it('ignores a press while the one before is being dealt with', () => {
  render(
    <GenericPressable
      accessibilityLabel="Add"
      onPress={onPress}
      testID="add"
    />,
  );

  fireEvent.press(screen.getByTestId('add'));

  expect(onPress).not.toHaveBeenCalled();
});

it('takes every press when told to', () => {
  render(
    <GenericPressable
      accessibilityLabel="Add"
      onPress={onPress}
      shouldAllowRapidPresses
      testID="add"
    />,
  );

  fireEvent.press(screen.getByTestId('add'));
  fireEvent.press(screen.getByTestId('add'));
  fireEvent.press(screen.getByTestId('add'));

  expect(onPress).toHaveBeenCalledTimes(3);
  expect(mockSingleExecution).not.toHaveBeenCalled();
});

it('still takes none while it is disabled', () => {
  render(
    <GenericPressable
      accessibilityLabel="Add"
      disabled
      onPress={onPress}
      shouldAllowRapidPresses
      testID="add"
    />,
  );

  fireEvent.press(screen.getByTestId('add'));

  expect(onPress).not.toHaveBeenCalled();
});
