/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The card with the bars: picking one by touch, by keyboard and with a screen
 * reader, what the headline says then, and bars that can be seen on the card in
 * every palette.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import type {PanGesture, TapGesture} from 'react-native-gesture-handler';
import {State} from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import type {ChartBar} from '@components/Statistics/period/chart/geometry';
import {
  getInkTones,
  getDayTones,
} from '@components/Statistics/period/chart/tones';
import UnitsCard from '@components/Statistics/period/UnitsCard';
import type {UnitsCardProps} from '@components/Statistics/period/UnitsCard';
import {getContrastRatio} from '@libs/Color';
import * as Localize from '@libs/Localize';
import {PALETTES} from '@libs/SessionColorPalettes';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';

const mockTranslate = (key: TranslationPaths, ...params: never[]) =>
  Localize.translate(CONST.LOCALES.EN, key, ...params);

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: mockTranslate}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 393, windowHeight: 852}),
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: Pressable,
  };
});

const mockUseTheme = jest.requireMock<{default: jest.Mock}>(
  '@hooks/useTheme',
).default;
const mockUseThemeStyles = jest.requireMock<{default: jest.Mock}>(
  '@hooks/useThemeStyles',
).default;
const createStyles = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index').default;
const lightTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
).default;
const darkTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
).default;

function applyTheme(theme: ThemeColors) {
  mockUseTheme.mockReturnValue(theme);
  mockUseThemeStyles.mockReturnValue(createStyles(theme));
}

/** Four days: a light one, a dry one, a heavy one, and one still to come. */
const BARS: ChartBar[] = [
  {key: '1', parts: [{tone: 1, value: 3}], state: 'counted'},
  {key: '2', parts: [], state: 'counted'},
  {key: '3', parts: [{tone: 3, value: 12}], state: 'counted'},
  {key: '4', parts: [], state: 'upcoming'},
];

const onOpenBar = jest.fn();

function renderCard(props: Partial<UnitsCardProps> = {}) {
  const getCard = (overrides: Partial<UnitsCardProps>) => (
    <UnitsCard
      title="Total"
      total="15"
      unit="units"
      sentence="8 fewer than in November (23)"
      chartKey="month-1"
      bars={BARS}
      tones={getDayTones(PALETTES.classic, darkTheme)}
      labels={[{index: 0, text: '1'}]}
      labelAnchor="center"
      readBar={index => ({
        name: `Day ${index + 1}`,
        value: String(BARS[index].parts.at(0)?.value ?? 0),
        unit: 'units',
        caption: `Caption ${index + 1}`,
        captionTone: 1,
        sessions: index === 1 ? undefined : '1 session',
        valueText: `Day ${index + 1} in words`,
      })}
      onOpenBar={onOpenBar}
      formatTick={String}
      // eslint-disable-next-line react/jsx-props-no-spreading -- one test changes one prop
      {...{...props, ...overrides}}
    />
  );
  const view = render(getCard({}));
  return {
    rerender: (overrides: Partial<UnitsCardProps>) =>
      view.rerender(getCard(overrides)),
  };
}

const chart = () => screen.getByTestId('statistics-units-chart');
const selectedName = () =>
  screen.queryByTestId('statistics-units-selected') === null
    ? null
    : (screen.getByText(/^Day \d$/).props.children as string);
const step = (actionName: 'increment' | 'decrement') =>
  fireEvent(chart(), 'accessibilityAction', {nativeEvent: {actionName}});
const press = (key: string) =>
  fireEvent(chart(), 'keyDown', {key, preventDefault: jest.fn()});

/** The plot is as wide as the card's inside without the grid labels. */
const tapAt = (x: number) =>
  act(() => {
    fireGestureHandler<TapGesture>(
      getByGestureTestId('statistics-units-chart-tap'),
      [
        {state: State.BEGAN, x},
        {state: State.ACTIVE, x},
        {state: State.END, x},
      ],
    );
  });

beforeEach(() => {
  jest.clearAllMocks();
  applyTheme(darkTheme);
});

describe('selecting a bar', () => {
  it('reads the bar under a tap and lets go on the second one', () => {
    renderCard();
    expect(selectedName()).toBeNull();
    tapAt(10);
    expect(selectedName()).toBe('Day 1');
    tapAt(12);
    expect(selectedName()).toBeNull();
  });

  it('follows a sideways drag and stops at the last day that counts', () => {
    renderCard();
    act(() => {
      fireGestureHandler<PanGesture>(
        getByGestureTestId('statistics-units-chart-scrub'),
        [
          {state: State.BEGAN, x: 10},
          {state: State.ACTIVE, x: 20},
          {x: 100},
          {x: 320},
          {state: State.END, x: 320},
        ],
      );
    });
    expect(selectedName()).toBe('Day 3');
  });

  it('steps with the screen reader, from either end', () => {
    renderCard();
    step('increment');
    expect(selectedName()).toBe('Day 1');
    step('increment');
    step('increment');
    step('increment');
    expect(selectedName()).toBe('Day 3');
    expect(chart().props['aria-valuetext']).toBe('Day 3 in words');
    step('decrement');
    expect(selectedName()).toBe('Day 2');
  });

  it('starts from the newest day when stepping back', () => {
    renderCard();
    step('decrement');
    expect(selectedName()).toBe('Day 3');
  });

  it('steps with the arrow keys and lets go with Escape', () => {
    renderCard();
    press('ArrowRight');
    press('ArrowRight');
    expect(selectedName()).toBe('Day 2');
    press('End');
    expect(selectedName()).toBe('Day 3');
    press('Escape');
    expect(selectedName()).toBeNull();
  });

  it('lets go when the bars change', () => {
    const {rerender} = renderCard();
    step('increment');
    rerender({chartKey: 'month-2'});
    expect(selectedName()).toBeNull();
  });

  it('does not select it again when the first bars are back', () => {
    const {rerender} = renderCard();
    step('increment');
    rerender({chartKey: 'month-2'});
    rerender({chartKey: 'month-1'});
    expect(selectedName()).toBeNull();
  });

  it('opens the sessions of the bar, where there are any', () => {
    renderCard();
    step('increment');
    fireEvent.press(screen.getByTestId('statistics-units-sessions-link'));
    expect(onOpenBar).toHaveBeenCalledWith(0);
    step('increment');
    expect(screen.queryByTestId('statistics-units-sessions-link')).toBeNull();
  });
});

describe('for a screen reader', () => {
  it('is one adjustable element named by its sentence', () => {
    renderCard();
    expect(chart().props.accessibilityRole).toBe('adjustable');
    expect(chart().props.accessibilityLabel).toBe(
      'Total: 15 units. 8 fewer than in November (23)',
    );
  });

  it('says that nothing is selected, and not a number', () => {
    renderCard();
    expect(chart().props['aria-valuetext']).toBe('Nothing selected');
    step('increment');
    press('Escape');
    expect(chart().props['aria-valuetext']).toBe('Nothing selected');
  });

  it('has a heading, as every other card', () => {
    renderCard();
    expect(screen.getByRole('heading')).toHaveTextContent('Total');
  });

  it('has nothing to step through without a counted bar', () => {
    renderCard({bars: [{key: '1', parts: [], state: 'upcoming'}]});
    expect(chart().props.accessibilityRole).toBe('image');
    step('increment');
    expect(selectedName()).toBeNull();
  });
});

describe('colours on the card', () => {
  const themes: Array<[string, ThemeColors]> = [
    ['light', lightTheme],
    ['dark', darkTheme],
  ];
  const cases = themes.flatMap(([name, theme]) =>
    Object.entries(PALETTES).map(
      ([palette, colors]) => [palette, name, colors, theme] as const,
    ),
  );

  it.each(cases)(
    'shows every kind of day in %s on %s',
    (_palette, _name, colors, theme) => {
      getDayTones(colors, theme).forEach(({fill, edge}) => {
        const seen = Math.max(
          getContrastRatio(fill, theme.cardBG),
          getContrastRatio(edge, theme.cardBG),
        );
        expect(seen).toBeGreaterThanOrEqual(1.4);
      });
    },
  );

  it.each(themes)('draws both lines at 3:1 or better on %s', (_name, theme) => {
    const [{fill}] = getInkTones(theme);
    expect(getContrastRatio(fill, theme.cardBG)).toBeGreaterThanOrEqual(3);
    expect(
      getContrastRatio(theme.chartComparison, theme.cardBG),
    ).toBeGreaterThanOrEqual(3);
  });

  it.each(cases)('renders in %s on %s', (_palette, _name, colors, theme) => {
    applyTheme(theme);
    renderCard({tones: getDayTones(colors, theme)});
    expect(chart()).toBeTruthy();
  });
});
