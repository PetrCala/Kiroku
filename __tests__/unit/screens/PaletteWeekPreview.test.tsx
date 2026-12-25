/* eslint-disable @typescript-eslint/naming-convention -- __esModule is dictated by Node's module shape */
import {render, screen} from '@testing-library/react-native';
import React from 'react';
import type {PaletteTileProps} from '@components/PaletteTile';
import PaletteWeekPreview from '@screens/Settings/Preferences/PaletteWeekPreview';
import type {SessionColorPalette} from '@src/types/onyx';

const PALETTE: SessionColorPalette = {
  green: '#111111',
  yellow: '#222222',
  orange: '#333333',
  red: '#444444',
  black: '#555555',
};

const mockWindow = {windowWidth: 393};
const mockSizes: Array<number | undefined> = [];

jest.mock('@hooks/useIsPlusPlanOn', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('@components/SessionScale', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => ({__esModule: true, default: () => null}));
jest.mock('@components/PaletteTile', () => ({
  __esModule: true,
  default: ({size}: PaletteTileProps) => {
    mockSizes.push(size);
    return null;
  },
}));

const GAPS = 6 * 6;
const MARGINS = 2 * 16;

describe('the two weeks with Kiroku Plus on', () => {
  beforeEach(() => {
    mockSizes.length = 0;
  });

  it.each([320, 360, 375, 393, 430, 1200])(
    'fit into their card at %i px',
    windowWidth => {
      mockWindow.windowWidth = windowWidth;
      render(<PaletteWeekPreview palette={PALETTE} />);

      expect(screen.getByTestId('palette-preview')).toBeTruthy();
      expect(mockSizes).toHaveLength(14);
      const size = mockSizes.at(0) ?? 0;
      expect(size * 7 + GAPS).toBeLessThanOrEqual(windowWidth - MARGINS);
      expect(size).toBeGreaterThanOrEqual(32);
    },
  );
});
