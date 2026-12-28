/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** Clearing the location history can't be undone, so one tap must not do it. */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import Navigation from '@libs/Navigation/Navigation';
import LocationHistoryScreen from '@screens/Settings/Privacy/LocationHistoryScreen';
import * as SessionLocations from '@userActions/SessionLocations';
import ROUTES from '@src/ROUTES';

jest.mock('@userActions/SessionLocations', () => ({purgeAll: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useStyledSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({safeAreaPaddingBottomStyle: {}}),
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/CheckboxWithLabel', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      label,
      isChecked,
      onInputChange,
    }: {
      label: string;
      isChecked: boolean;
      onInputChange: (value: boolean) => void;
    }) => (
      <Pressable
        accessibilityRole="checkbox"
        onPress={() => onInputChange(!isChecked)}>
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@components/Button', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      isDisabled,
      onPress,
    }: {
      text: string;
      isDisabled: boolean;
      onPress: () => void;
    }) => (
      <Pressable
        accessibilityRole="button"
        disabled={isDisabled}
        onPress={onPress}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});

const clearButton = () =>
  screen.getByText('privacyScreen.clearLocationHistory.label');
const acknowledgement = () =>
  screen.getByText('privacyScreen.clearLocationHistory.acknowledge');

describe('LocationHistoryScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    render(<LocationHistoryScreen />);
  });

  it('clears nothing until the user says they understand', () => {
    fireEvent.press(clearButton());

    expect(SessionLocations.purgeAll).not.toHaveBeenCalled();
    expect(Navigation.goBack).not.toHaveBeenCalled();
  });

  it('clears the history and returns to Privacy once they do', () => {
    fireEvent.press(acknowledgement());
    fireEvent.press(clearButton());

    expect(SessionLocations.purgeAll).toHaveBeenCalledTimes(1);
    expect(Navigation.goBack).toHaveBeenCalledWith(ROUTES.SETTINGS_PRIVACY);
  });

  it('locks the button again when the box is unticked', () => {
    fireEvent.press(acknowledgement());
    fireEvent.press(acknowledgement());
    fireEvent.press(clearButton());

    expect(SessionLocations.purgeAll).not.toHaveBeenCalled();
  });
});
