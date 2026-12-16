/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The number and scale block the feed card, the session page and the photo
 * viewer share (docs/session-feed.md, 8.5). What this pins down is how many
 * steps are filled and in what, that a blackout is one line, which colours
 * belong to a photo, and when there is a duration.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {TextStyle, ViewStyle} from 'react-native';
import {render, screen} from '@testing-library/react-native';
import SessionNumberBlock from '@components/SessionNumberBlock';
import type {SessionNumberBlockProps} from '@components/SessionNumberBlock';
import {getContrastRatio} from '@libs/Color';
import {PALETTES} from '@libs/SessionColorPalettes';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@components/Icon', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({fill, width}: {fill: string; width: number}) => (
      <View testID="drink-icon" fill={fill} width={width} />
    ),
  };
});

const mockUseTheme = jest.requireMock<{default: jest.Mock}>(
  '@hooks/useTheme',
).default;
const mockUseThemeStyles = jest.requireMock<{default: jest.Mock}>(
  '@hooks/useThemeStyles',
).default;
const mockUseStyleUtils = jest.requireMock<{default: jest.Mock}>(
  '@hooks/useStyleUtils',
).default;

const createStyles = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index').default;
const createStyleUtils = jest.requireActual<{
  default: (theme: ThemeColors, styles: ThemeStyles) => unknown;
}>('@styles/utils').default;
const lightTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
).default;
const darkTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
).default;

/** Draws the block in the app's own styles for a theme. */
function applyTheme(theme: ThemeColors) {
  const styles = createStyles(theme);
  mockUseTheme.mockReturnValue(theme);
  mockUseThemeStyles.mockReturnValue(styles);
  mockUseStyleUtils.mockReturnValue(createStyleUtils(theme, styles));
}

const THEMES: Array<[string, ThemeColors]> = [
  ['light', lightTheme],
  ['dark', darkTheme],
];
const STEPS = [0, 1, 2, 3];
const {green, yellow, orange, red, black} = PALETTES.classic;
const STEP_COLORS = [green, yellow, orange, red];
const HOUR = 60 * 60 * 1000;

const NUMBERS: SessionNumbers = {
  units: 4,
  unitsStep: 1,
  unitsColor: yellow,
  isBlackout: false,
  isLive: false,
  durationMs: 3 * HOUR,
  drinkCounts: [
    {key: 'small_beer', count: 1},
    {key: 'wine', count: 3},
  ],
};

function renderBlock(
  numbers: Partial<SessionNumbers> = {},
  props: Partial<SessionNumberBlockProps> = {},
) {
  return render(
    // eslint-disable-next-line react/jsx-props-no-spreading -- test helper
    <SessionNumberBlock numbers={{...NUMBERS, ...numbers}} {...props} />,
  );
}

function styleOf(testID: string): ViewStyle & TextStyle {
  const {style} = screen.getByTestId(testID, {includeHiddenElements: true})
    .props as {style: ViewStyle & TextStyle};
  return StyleSheet.flatten(style);
}

const stepStyles = () =>
  STEPS.map(step => styleOf(`session-number-scale-${step}`));

beforeEach(() => applyTheme(lightTheme));

describe.each(THEMES)('SessionNumberBlock in the %s theme', (_name, theme) => {
  beforeEach(() => applyTheme(theme));

  it.each(STEPS)(
    'fills every step up to step %d, all in the colour of the session',
    unitsStep => {
      const unitsColor = STEP_COLORS[unitsStep];
      renderBlock({unitsStep, unitsColor});

      expect(stepStyles().map(style => style.backgroundColor)).toEqual(
        STEPS.map(step =>
          step <= unitsStep ? unitsColor : theme.skeletonBase,
        ),
      );
      expect(stepStyles().map(style => !!style.borderWidth)).toEqual(
        STEPS.map(step => step <= unitsStep),
      );
    },
  );

  it('draws a blackout as one line that shows on the card', () => {
    renderBlock({isBlackout: true, unitsColor: black, unitsStep: 3});

    expect(
      screen.queryByTestId('session-number-scale-0', {
        includeHiddenElements: true,
      }),
    ).toBeNull();
    const line = styleOf('session-number-scale-blackout');
    expect(line.backgroundColor).toBe(black);
    expect(
      getContrastRatio(String(line.borderColor), theme.cardBG),
    ).toBeGreaterThanOrEqual(3);
  });

  it('works the edge out against the surface it lies on', () => {
    // The worst a palette can hold: the surface's own colour.
    renderBlock({unitsColor: theme.appBG}, {surfaceColor: theme.appBG});

    expect(
      getContrastRatio(String(stepStyles()[0].borderColor), theme.appBG),
    ).toBeGreaterThanOrEqual(3);
  });

  it('is white on a photo, over the scrim', () => {
    renderBlock({}, {isOnPhoto: true});

    expect(styleOf('session-number-units').color).toBe(theme.white);
    expect(styleOf('session-number-duration').color).toBe(theme.white);
    for (const icon of screen.getAllByTestId('drink-icon')) {
      expect((icon.props as {fill: string}).fill).toBe(theme.white);
    }
    expect(styleOf('session-number-scale').backgroundColor).toBe(
      'rgba(13, 17, 23, 0.72)',
    );
    expect(stepStyles().map(style => style.backgroundColor)).toEqual([
      yellow,
      yellow,
      theme.photoScaleTrack,
      theme.photoScaleTrack,
    ]);
  });

  it('uses the text colours off a photo', () => {
    renderBlock();

    expect(styleOf('session-number-units').color).toBe(theme.text);
    expect(styleOf('session-number-duration').color).toBe(theme.textSupporting);
  });
});

describe('the scale in the corners of a card', () => {
  const CARD_RADIUS = 12;
  const fillOf = (step: number | 'blackout') =>
    screen.queryByTestId(`session-number-scale-${step}-fill`, {
      includeHiddenElements: true,
    });
  const fillStyleOf = (step: number | 'blackout') =>
    styleOf(`session-number-scale-${step}-fill`);

  it('curves the outline around the centre of the corner of the card', () => {
    renderBlock({unitsStep: 3}, {cardRadius: CARD_RADIUS});

    const outline = styleOf('session-number-scale-0');
    const fill = fillStyleOf(0);
    expect(outline.padding).toBe(1);
    expect(outline.backgroundColor).not.toBe(yellow);
    expect(fill.backgroundColor).toBe(yellow);
    expect(fill.borderBottomLeftRadius).toBe(CARD_RADIUS - 1);
    // Any lower, and the radius would be scaled down to fit.
    expect(Number(fill.height)).toBeGreaterThanOrEqual(CARD_RADIUS - 1);
  });

  it('is round on the left of the first step and the right of the last', () => {
    renderBlock({unitsStep: 3}, {cardRadius: CARD_RADIUS});

    expect(fillStyleOf(0).borderBottomRightRadius).toBe(0);
    expect(fillOf(1)).toBeNull();
    expect(fillOf(2)).toBeNull();
    expect(fillStyleOf(3).borderBottomLeftRadius).toBe(0);
    expect(fillStyleOf(3).borderBottomRightRadius).toBe(CARD_RADIUS - 1);
  });

  it('leaves a last step that was not reached alone', () => {
    renderBlock({unitsStep: 2}, {cardRadius: CARD_RADIUS});

    expect(fillOf(0)).not.toBeNull();
    expect(fillOf(3)).toBeNull();
  });

  it('is round on both sides of a blackout', () => {
    renderBlock(
      {isBlackout: true, unitsColor: black},
      {cardRadius: CARD_RADIUS},
    );

    const fill = fillStyleOf('blackout');
    expect(fill.borderBottomLeftRadius).toBe(CARD_RADIUS - 1);
    expect(fill.borderBottomRightRadius).toBe(CARD_RADIUS - 1);
  });

  it('is square where no card holds it', () => {
    renderBlock({unitsStep: 3});

    expect(STEPS.map(fillOf)).toEqual([null, null, null, null]);
  });
});

it('looks the same on a photo in both themes', () => {
  const looks = THEMES.map(([, theme]) => {
    applyTheme(theme);
    const view = renderBlock(
      {isBlackout: true, unitsColor: black},
      {isOnPhoto: true},
    );
    const look = [
      'session-number-units',
      'session-number-scale',
      'session-number-scale-blackout',
    ].map(testID => {
      const {color, backgroundColor, borderColor} = styleOf(testID);
      return {color, backgroundColor, borderColor};
    });
    view.unmount();
    return look;
  });

  expect(looks[0]).toEqual(looks[1]);
});

describe('the number row', () => {
  it('shows the units, the duration and one count per drink type', () => {
    renderBlock();

    expect(screen.getByTestId('session-number-units')).toHaveTextContent('4');
    expect(
      screen.getByText('sessionNumbers.units:{"unitCount":4}'),
    ).toBeTruthy();
    expect(screen.getByTestId('session-number-duration')).toHaveTextContent(
      '3h 0m',
    );
    expect(
      screen.getByTestId('session-number-drink-small_beer'),
    ).toHaveTextContent('1');
    expect(screen.getByTestId('session-number-drink-wine')).toHaveTextContent(
      '3',
    );
  });

  it('draws a small beer smaller than the rest', () => {
    renderBlock();

    expect(
      screen
        .getAllByTestId('drink-icon')
        .map(icon => (icon.props as {width: number}).width),
    ).toEqual([13, 16]);
  });

  it('says "so far" while the session runs', () => {
    renderBlock({isLive: true, durationMs: HOUR});

    expect(screen.getByTestId('session-number-duration')).toHaveTextContent(
      'sessionNumbers.soFar:{"duration":"1h 0m"}',
    );
  });

  it('has no duration when nobody knows it, and no drinks when there are none', () => {
    renderBlock({durationMs: undefined, units: 0, drinkCounts: []});

    expect(screen.queryByTestId('session-number-duration')).toBeNull();
    expect(screen.queryAllByTestId(/^session-number-drink-/)).toHaveLength(0);
    expect(screen.getByTestId('session-number-units')).toHaveTextContent('0');
  });

  it('wraps the drinks to a second line, and grows when larger type needs it', () => {
    const styles = createStyles(lightTheme);

    expect(styles.sessionNumberDrinks.flexWrap).toBe('wrap');
    expect(styles.sessionNumberRow.minHeight).toBe(48);
    expect(styles.sessionNumberRow).not.toHaveProperty('height');
  });

  it('keeps the scale from screen readers', () => {
    renderBlock();

    expect(screen.queryByTestId('session-number-scale')).toBeNull();
  });
});
