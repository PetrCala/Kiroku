/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The flag's two sides (contributingGuides/FEATURE_FLAGS.md): one screen each,
 * and neither loads the other's modules. The old one brings Skia and Victory.
 */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import useFeatureFlag from '@hooks/useFeatureFlag';
import StatisticsScreen from '@screens/Statistics/StatisticsScreen';

const mockLoaded: string[] = [];

jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: jest.fn(() => false),
}));

jest.mock('@screens/Statistics/LegacyStatisticsScreen', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  mockLoaded.push('old');
  return {__esModule: true, default: () => <View testID="old" />};
});

jest.mock('@screens/Statistics/period/PeriodStatisticsScreen', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  mockLoaded.push('new');
  return {__esModule: true, default: () => <View testID="new" />};
});

const mockUseFeatureFlag = jest.mocked(useFeatureFlag);

it('loads the old screen only while the flag is off, then the new one', () => {
  mockUseFeatureFlag.mockReturnValue(false);
  render(<StatisticsScreen />);
  expect(screen.getByTestId('old')).toBeTruthy();
  expect(screen.queryByTestId('new')).toBeNull();
  expect(mockUseFeatureFlag).toHaveBeenCalledWith('NEW_STATISTICS');
  expect(mockLoaded).toEqual(['old']);

  mockUseFeatureFlag.mockReturnValue(true);
  screen.rerender(<StatisticsScreen />);
  expect(screen.getByTestId('new')).toBeTruthy();
  expect(screen.queryByTestId('old')).toBeNull();
  expect(mockLoaded).toEqual(['old', 'new']);
});
