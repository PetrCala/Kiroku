import {getContrastRatio, rgbToHex} from '@libs/Color';
import {UNITS_SCALE_COLORS} from '@libs/DataHandling';
import {getVisibleSwatchEdge, PALETTES} from '@libs/SessionColorPalettes';
import type {ThemeColors} from '@styles/theme/types';

const lightTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
).default;
const darkTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
).default;

/** Every colour the units scale takes in a preset palette. */
const PRESET_COLORS = Object.values(PALETTES).flatMap(palette =>
  UNITS_SCALE_COLORS.map(name => palette[name]),
);

/** Colours across the whole cube, for what a user can pick themselves. */
const CHANNELS = [0, 51, 102, 153, 204, 255];
const CUSTOM_COLORS = CHANNELS.flatMap(r =>
  CHANNELS.flatMap(g => CHANNELS.map(b => rgbToHex({r, g, b}))),
);

describe.each([
  ['light', lightTheme],
  ['dark', darkTheme],
])('getVisibleSwatchEdge in the %s theme', (_name, {appBG, text}) => {
  it.each([
    ['preset', PRESET_COLORS],
    ['custom', [...CUSTOM_COLORS, appBG]],
  ])('shows every %s colour at 3:1 or more', (_kind, colors) => {
    const faint = colors.filter(
      color =>
        getContrastRatio(getVisibleSwatchEdge(color, appBG, text), appBG) < 3,
    );

    expect(colors.length).toBeGreaterThan(0);
    expect(faint).toEqual([]);
  });

  it('leaves a colour that shows by itself as it is', () => {
    const clear = PRESET_COLORS.filter(
      color => getContrastRatio(color, appBG) >= 3,
    );

    expect(clear.length).toBeGreaterThan(0);
    expect(
      clear.map(color => getVisibleSwatchEdge(color, appBG, text)),
    ).toEqual(clear);
  });

  it('gives back a colour it cannot read', () => {
    expect(getVisibleSwatchEdge('yellow', appBG, text)).toBe('yellow');
  });
});
