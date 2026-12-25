/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The choice of a figure in a group's statistics (docs/group-statistics.md,
 * 4.7): which one is chosen can be seen without telling two greys apart.
 */
import {render, screen} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import type {ReactTestInstance} from 'react-test-renderer';
import FigureTabs from '@components/Groups/statistics/FigureTabs';
import useThemeStyles from '@hooks/useThemeStyles';
import {getContrastRatio} from '@libs/Color';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import type {GroupStatisticsFigure} from '@src/types/onyx';
import type {GroupScreenMocks as Mocks} from '../utils/groupScreenMocks';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock(
  '@hooks/useLocalize',
  () => jest.requireActual<Mocks>('../utils/groupScreenMocks').localize,
);
jest.mock(
  '@components/Pressable',
  () => jest.requireActual<Mocks>('../utils/groupScreenMocks').pressable,
);

const FIGURES = ['freeDays', 'units', 'sessions', 'drinks'] as const;
const createStyles = jest.requireActual<{
  default: (colors: ThemeColors) => ThemeStyles;
}>('@styles/index').default;
const themes = (['light', 'dark'] as const).map(
  name =>
    [
      name,
      name === 'light'
        ? jest.requireActual<{default: ThemeColors}>(
            '@styles/theme/themes/light',
          ).default
        : jest.requireActual<{default: ThemeColors}>(
            '@styles/theme/themes/dark',
          ).default,
    ] as const,
);

function getPills(theme: ThemeColors, selected: GroupStatisticsFigure) {
  jest.mocked(useThemeStyles).mockReturnValue(createStyles(theme));
  render(
    <FigureTabs
      figures={FIGURES}
      selected={selected}
      onSelect={() => {}}
      isUnderSwitch
    />,
  );
  const pills = FIGURES.map(figure => {
    const [pill] = screen.getByTestId(`group-statistics-figure-${figure}`)
      .children as ReactTestInstance[];
    return StyleSheet.flatten(pill.props.style as StyleProp<ViewStyle>);
  });
  screen.unmount();
  return pills;
}

describe.each(themes)('the chosen figure in %s', (_name, theme) => {
  it('has an outline that stands out from the page, its pill and the others', () => {
    const [, chosen, other] = getPills(theme, 'units');
    const outline = String(chosen.borderColor);
    expect(chosen.borderWidth).toBeGreaterThanOrEqual(1);
    [theme.appBG, chosen.backgroundColor, other.backgroundColor].forEach(
      around =>
        expect(
          getContrastRatio(outline, String(around)),
        ).toBeGreaterThanOrEqual(3),
    );
    // The others have none to see.
    expect(other.borderColor).toBe(other.backgroundColor);
  });

  it('is as large as it was before, so that nothing moves', () => {
    const size = ({
      borderColor: _borderColor,
      backgroundColor: _backgroundColor,
      ...rest
    }: ViewStyle) => rest;
    const [before] = getPills(theme, 'units');
    const [after] = getPills(theme, 'freeDays');
    expect(size(after)).toEqual(size(before));
  });
});
