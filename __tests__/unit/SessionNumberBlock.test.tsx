/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The number and bar block the feed card, the session page and the photo
 * viewer share (docs/session-feed.md, 8.5). What this pins down is how long
 * each drink's block is, its colour and an edge that shows on whatever it
 * lies on, the corners in a card, a blackout as one line, which colours belong
 * to a photo, and when there is a duration.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {TextStyle, ViewStyle} from 'react-native';
import {render, screen} from '@testing-library/react-native';
import SessionNumberBlock from '@components/SessionNumberBlock';
import type {SessionNumberBlockProps} from '@components/SessionNumberBlock';
import SessionNumberDrinks from '@components/SessionNumberBlock/SessionNumberDrinks';
import {getContrastRatio} from '@libs/Color';
import {roundToTwoDecimalPlaces} from '@libs/NumberUtils';
import {PALETTES} from '@libs/SessionColorPalettes';
import type {SessionDrinkBlock, SessionNumbers} from '@libs/SessionNumbers';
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
const {green, yellow, orange, red, black} = PALETTES.classic;
const CARD_RADIUS = 12;
const HOUR = 60 * 60 * 1000;
const GAP = 2;

/** `count` drinks of `units` each, all in one colour. */
function drinks(count: number, units = 1, color = green): SessionDrinkBlock[] {
  return Array.from({length: count}, () => ({units, color}));
}

const NUMBERS: SessionNumbers = {
  units: 4,
  unitsColor: yellow,
  isBlackout: false,
  isLive: false,
  durationMs: 3 * HOUR,
  drinkCounts: [
    {key: 'small_beer', count: 1},
    {key: 'wine', count: 3},
  ],
  drinkBlocks: [
    {units: 0.5, color: green},
    {units: 1.5, color: green},
    {units: 1, color: yellow},
    {units: 1, color: yellow},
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

/** A night of these blocks, its units and colour taken from them. */
function renderNight(
  drinkBlocks: SessionDrinkBlock[],
  props: Partial<SessionNumberBlockProps> = {},
) {
  return renderBlock(
    {
      drinkBlocks,
      // Rounded, as `getSessionNumbers` hands it over.
      units: roundToTwoDecimalPlaces(
        drinkBlocks.reduce((sum, block) => sum + block.units, 0),
      ),
      unitsColor: drinkBlocks.at(-1)?.color ?? green,
    },
    props,
  );
}

function styleOf(testID: string): ViewStyle & TextStyle {
  const {style} = screen.getByTestId(testID, {includeHiddenElements: true})
    .props as {style: ViewStyle & TextStyle};
  return StyleSheet.flatten(style);
}

const hidden = {includeHiddenElements: true};
const block = (index: number) => styleOf(`session-number-block-${index}`);
const edge = (index: number) => styleOf(`session-number-block-${index}-edge`);
const fill = (index: number) => styleOf(`session-number-block-${index}-fill`);
const blocks = () =>
  screen.queryAllByTestId(/^session-number-block-\d+$/, hidden);
/** A block's share of the bar, in percent. */
const widthOf = (index: number) => parseFloat(block(index).width as string);

beforeEach(() => applyTheme(lightTheme));

describe.each(THEMES)('SessionNumberBlock in the %s theme', (_name, theme) => {
  beforeEach(() => applyTheme(theme));

  it('draws one block per drink, in the order and colour of each', () => {
    const night = [green, yellow, orange, red].map(color => ({
      units: 1,
      color,
    }));
    renderNight(night, {cardRadius: CARD_RADIUS});

    expect(blocks()).toHaveLength(4);
    night.forEach(({color}, index) => {
      expect(fill(index).backgroundColor).toBe(color);
    });
  });

  it.each([
    ['green', green],
    ['yellow', yellow],
    ['orange', orange],
    ['red', red],
    ['black', black],
  ])('gives a %s block an edge that shows on the card', (_color, color) => {
    renderNight([{units: 1, color}]);

    expect(
      getContrastRatio(String(edge(0).backgroundColor), theme.cardBG),
    ).toBeGreaterThanOrEqual(3);
  });

  it("works each block's edge out against the surface it lies on", () => {
    // The worst a palette can hold: the surface's own colour.
    renderNight(
      [
        {units: 1, color: green},
        {units: 1, color: theme.appBG},
      ],
      {
        surfaceColor: theme.appBG,
      },
    );

    for (const index of [0, 1]) {
      expect(
        getContrastRatio(String(edge(index).backgroundColor), theme.appBG),
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('gives each block an edge that shows over the scrim on a photo', () => {
    // The scrim's own colour, the hardest a block can be on a photo.
    renderNight([{units: 1, color: theme.photoScrim}, ...drinks(1, 1, red)], {
      isOnPhoto: true,
    });

    for (const index of [0, 1]) {
      expect(
        getContrastRatio(String(edge(index).backgroundColor), theme.photoScrim),
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('draws a blackout as one line in black, with an edge that shows', () => {
    renderBlock(
      {isBlackout: true, unitsColor: black, drinkBlocks: drinks(5, 1, black)},
      {cardRadius: CARD_RADIUS},
    );

    expect(blocks()).toHaveLength(0);
    const scale = screen.getByTestId('session-number-scale', hidden);
    expect(scale.children).toHaveLength(1);
    expect(styleOf('session-number-blackout').flex).toBe(1);
    expect(styleOf('session-number-blackout-fill').backgroundColor).toBe(black);
    expect(
      getContrastRatio(
        String(styleOf('session-number-blackout').backgroundColor),
        theme.cardBG,
      ),
    ).toBeGreaterThanOrEqual(3);
  });

  it('is white on a photo, over the scrim at 72%', () => {
    renderBlock({}, {isOnPhoto: true});

    expect(styleOf('session-number-units').color).toBe(theme.white);
    expect(styleOf('session-number-duration').color).toBe(theme.white);
    for (const icon of screen.getAllByTestId('drink-icon')) {
      expect((icon.props as {fill: string}).fill).toBe(theme.white);
    }
    expect(styleOf('session-number-scale').backgroundColor).toBe(
      'rgba(13, 17, 23, 0.72)',
    );
  });

  it('uses the text colours off a photo, and nothing behind the bar', () => {
    renderBlock();

    expect(styleOf('session-number-units').color).toBe(theme.text);
    expect(styleOf('session-number-duration').color).toBe(theme.textSupporting);
    expect(styleOf('session-number-scale').backgroundColor).toBeUndefined();
  });
});

describe('the width of a block', () => {
  it('is a twelfth of the bar for 1 unit, gap included', () => {
    renderNight(drinks(1));

    expect(widthOf(0)).toBeCloseTo(100 / 12);
    expect(block(0).paddingRight).toBe(GAP);
  });

  it('is half that for half a unit', () => {
    renderNight([...drinks(1, 0.5), ...drinks(1)]);

    expect(widthOf(0)).toBeCloseTo(100 / 24);
    expect(widthOf(1)).toBeCloseTo(100 / 12);
  });

  it('keeps a unit as long whatever the number of drinks', () => {
    renderNight([...drinks(1, 2), ...drinks(6, 0.5)]);

    expect(widthOf(0)).toBeCloseTo(200 / 12);
    expect(widthOf(1)).toBeCloseTo(50 / 12);
  });

  it('fills the bar at exactly 12 units, with no gap after the last block', () => {
    renderNight(drinks(12));

    const widths = blocks().map((_, index) => widthOf(index));
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(100);
    for (let index = 0; index < 11; index++) {
      expect(block(index).paddingRight).toBe(GAP);
    }
    expect(block(11).paddingRight).toBe(0);
  });

  it('is full at 12 units that only add up to 11.999...', () => {
    renderNight(drinks(10, 1.2), {cardRadius: 12});

    expect(block(9).paddingRight).toBe(0);
    expect(styleOf('session-number-block-9-fill').borderBottomRightRadius).toBe(
      11,
    );
  });

  it('fits a longer night into the bar by its own total', () => {
    renderNight([...drinks(12), ...drinks(1, 4)]);

    expect(widthOf(0)).toBeCloseTo(100 / 16);
    expect(widthOf(12)).toBeCloseTo(400 / 16);
    expect(block(12).paddingRight).toBe(0);
  });

  it('leaves the rest empty, with a gap after the last block, short of 12', () => {
    renderNight(drinks(3));

    const scale = screen.getByTestId('session-number-scale', hidden);
    expect(scale.children).toHaveLength(3);
    expect(block(2).paddingRight).toBe(GAP);
  });

  it('draws nothing at 0 units and keeps 6 high', () => {
    renderNight([]);

    const scale = screen.getByTestId('session-number-scale', hidden);
    expect(scale.children).toHaveLength(0);
    expect(styleOf('session-number-scale').height).toBe(6);
  });
});

describe('the corners in a card', () => {
  it("curves the first block's left edge around the card's corner", () => {
    renderNight(drinks(3), {cardRadius: CARD_RADIUS});

    expect(edge(0).padding).toBe(1);
    expect(fill(0).borderBottomLeftRadius).toBe(CARD_RADIUS - 1);
    expect(fill(0).borderBottomRightRadius).toBe(0);
    // Any lower or narrower, and the radius would be scaled down to fit.
    expect(Number(fill(0).height)).toBeGreaterThanOrEqual(CARD_RADIUS);
    expect(fill(0).minWidth).toBeGreaterThanOrEqual(CARD_RADIUS);
    for (const index of [1, 2]) {
      expect(fill(index).borderBottomLeftRadius).toBe(0);
      expect(fill(index).borderBottomRightRadius).toBe(0);
    }
  });

  it('keeps a first block narrower than the radius tied to the left corner', () => {
    // Half a unit of 13 is 11 wide on a 343 card, less the gap.
    renderNight([...drinks(1, 0.5), ...drinks(1, 12.5)], {
      cardRadius: CARD_RADIUS,
    });

    expect(fill(0).left).toBe(0);
    expect(fill(0).right).toBeUndefined();
    expect(fill(0).width).toBe('100%');
    expect(fill(0).minWidth).toBeGreaterThanOrEqual(CARD_RADIUS);
  });

  it('curves the right edge of the last block only when the night fills the bar', () => {
    renderNight(drinks(12), {cardRadius: CARD_RADIUS});

    expect(fill(11).borderBottomLeftRadius).toBe(0);
    expect(fill(11).borderBottomRightRadius).toBe(CARD_RADIUS - 1);
    expect(fill(11).right).toBe(0);
    expect(fill(11).left).toBeUndefined();
    expect(fill(11).minWidth).toBeGreaterThanOrEqual(CARD_RADIUS);
    expect(fill(10).borderBottomRightRadius).toBe(0);
  });

  it('gives one drink that fills the bar both corners', () => {
    renderNight(drinks(1, 14), {cardRadius: CARD_RADIUS});

    expect(widthOf(0)).toBeCloseTo(100);
    expect(block(0).paddingRight).toBe(0);
    expect(fill(0).borderBottomLeftRadius).toBe(CARD_RADIUS - 1);
    expect(fill(0).borderBottomRightRadius).toBe(CARD_RADIUS - 1);
    expect(fill(0).left).toBe(0);
    expect(fill(0).right).toBe(0);
  });

  it('gives a blackout both corners', () => {
    renderBlock(
      {isBlackout: true, unitsColor: black},
      {cardRadius: CARD_RADIUS},
    );

    const blackout = styleOf('session-number-blackout-fill');
    expect(blackout.borderBottomLeftRadius).toBe(CARD_RADIUS - 1);
    expect(blackout.borderBottomRightRadius).toBe(CARD_RADIUS - 1);
  });

  it('is square where no card holds it, with a 1 pt edge', () => {
    renderNight(drinks(12));

    for (const index of [0, 11]) {
      expect(edge(index).padding).toBe(1);
      expect(fill(index).borderBottomLeftRadius).toBe(0);
      expect(fill(index).borderBottomRightRadius).toBe(0);
      expect(fill(index).height).toBe(styleOf('session-number-scale').height);
    }
  });
});

it('looks the same on a photo in both themes', () => {
  const looks = THEMES.map(([, theme]) => {
    applyTheme(theme);
    const view = renderBlock({}, {isOnPhoto: true});
    const blackout = renderBlock(
      {isBlackout: true, unitsColor: black},
      {isOnPhoto: true},
    );
    const look = [
      'session-number-units',
      'session-number-scale',
      'session-number-block-0-edge',
      'session-number-block-0-fill',
      'session-number-block-3-edge',
      'session-number-block-3-fill',
    ].map(testID => {
      const {color, backgroundColor} = StyleSheet.flatten(
        (view.getAllByTestId(testID, hidden)[0].props as {style: ViewStyle})
          .style,
      ) as TextStyle;
      return {color, backgroundColor};
    });
    look.push(
      ...['session-number-blackout', 'session-number-blackout-fill'].map(
        testID => ({
          backgroundColor: StyleSheet.flatten(
            (blackout.getByTestId(testID, hidden).props as {style: ViewStyle})
              .style,
          ).backgroundColor,
          color: undefined,
        }),
      ),
    );
    view.unmount();
    blackout.unmount();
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

  it('keeps the drinks of a joined row on one line, as wide as they are', () => {
    const styles = createStyles(lightTheme);

    // Yoga turns `flexBasis: 'auto'` into 0 next to a `flex` above 0, and the
    // drinks then have no width: the icon leaves the card, the count is gone.
    expect(
      StyleSheet.flatten([
        styles.sessionNumberDrinks,
        styles.sessionNumberDrinksOneLine,
      ]),
    ).toEqual(
      expect.objectContaining({
        flexGrow: 0,
        flexShrink: 1,
        flexBasis: 'auto',
        flexWrap: 'nowrap',
        columnGap: 0,
        overflow: 'hidden',
      }),
    );
    expect(styles.sessionNumberDrinks).not.toHaveProperty('flex');
  });

  it('puts room that gives way between the drinks on one line, and none before the first', () => {
    const styles = createStyles(lightTheme);
    const drinkCounts: SessionNumbers['drinkCounts'] = [
      {key: 'small_beer', count: 1},
      {key: 'beer', count: 12},
      {key: 'wine', count: 2},
    ];
    render(<SessionNumberDrinks drinkCounts={drinkCounts} isOneLine />);

    const {children} = screen.getByTestId('session-number-drinks');
    expect(
      children.map(child =>
        typeof child === 'string' ? child : (child.props.testID as string),
      ),
    ).toEqual([
      'session-number-drink-small_beer',
      undefined,
      'session-number-drink-beer',
      undefined,
      'session-number-drink-wine',
    ]);
    // The counts don't give way, so a gap is the first thing to. Its size is a
    // width: a browser sizes the drinks without looking at a `flexBasis`.
    expect(styles.sessionNumberDrinkGap).toEqual(
      expect.objectContaining({flexShrink: 1, width: 12, minWidth: 4}),
    );
    expect(styles.sessionNumberDrinkGap).not.toHaveProperty('flexBasis');
    expect(styles.sessionNumberDrink).not.toHaveProperty('flexShrink');
  });

  it('has no room of that kind between drinks that wrap', () => {
    renderBlock();

    const {children} = screen.getByTestId('session-number-drinks');
    expect(children).toHaveLength(
      screen.getAllByTestId(/^session-number-drink-/).length,
    );
  });

  it('keeps the bar from screen readers', () => {
    renderBlock();

    expect(screen.queryByTestId('session-number-scale')).toBeNull();
  });
});
