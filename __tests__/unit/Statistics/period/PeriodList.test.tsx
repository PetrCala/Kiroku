/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The list of all periods. Its rows are only drawn again when something about
 * them changes, so these tests are also about nothing old staying in them.
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import * as Localize from '@libs/Localize';
import {buildLedger, getPeriod, toDayNumber} from '@libs/Statistics/ledger';
import type {PeriodTotals} from '@libs/Statistics/ledger';
import PeriodList from '@screens/Statistics/period/sheets/PeriodList';
import PeriodRow from '@screens/Statistics/period/sheets/PeriodRow';
import createStatisticsWords from '@screens/Statistics/period/words';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useStyledSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({paddingBottom: 0}),
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, PressableWithFeedback: Pressable};
});

const theme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
).default;
const createStyles = jest.requireActual<{
  default: (colors: ThemeColors) => ThemeStyles;
}>('@styles/index').default;

const OPTIONS = {today: toDayNumber('2026-12-23'), weekStart: 1} as const;
const WORDS = createStatisticsWords({
  translate: ((key: TranslationPaths, ...params: never[]) =>
    Localize.translate(CONST.LOCALES.EN, key, ...params)) as never,
  preferredLocale: CONST.LOCALES.EN,
  today: OPTIONS.today,
});
const onSelect = jest.fn();

/** A ledger with so many beers on each of these days. */
function getLedger(beersByDay: Record<string, number>) {
  const sessions = Object.fromEntries(
    Object.entries(beersByDay).map(([day, beer]) => {
      const start = Date.parse(`${day}T20:00:00Z`);
      const session: DrinkingSession = {
        type: CONST.SESSION.TYPES.EDIT,
        start_time: start,
        end_time: start,
        ongoing: false,
        timezone: 'UTC' as DrinkingSession['timezone'],
        blackout: false,
        note: '',
        drinks: {[start]: {beer}},
      };
      return [day, session];
    }),
  );
  return buildLedger(sessions, {
    personId: 'me',
    drinksToUnits: {
      small_beer: 0.5,
      beer: 1,
      wine: 1,
      weak_shot: 0.5,
      strong_shot: 1,
      cocktail: 1.5,
      other: 1,
    },
    timezone: 'UTC',
  });
}

const getMonth = (offset: number, firstDay = '2023-01-01') =>
  getPeriod('month', offset, {...OPTIONS, firstDay: toDayNumber(firstDay)});

function getList(
  ledger: ReturnType<typeof getLedger>,
  {offset = 0, isLoaded = true} = {},
) {
  return (
    <PeriodList
      ledger={ledger}
      period={getMonth(offset)}
      options={OPTIONS}
      words={WORDS}
      onSelect={onSelect}
      isLoaded={() => isLoaded}
    />
  );
}

const getRow = (periodsBack: number) =>
  screen.getByTestId(`statistics-period-row-${periodsBack}`);

beforeEach(() => {
  onSelect.mockClear();
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useTheme')
    .default.mockReturnValue(theme);
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useThemeStyles')
    .default.mockReturnValue(createStyles(theme));
});

describe('a row', () => {
  const TOTALS: PeriodTotals = {period: getMonth(0), units: 3, drinkingDays: 1};
  const draw = (
    props: Partial<React.ComponentProps<typeof PeriodRow>> = {},
  ) => (
    <PeriodRow
      totals={TOTALS}
      words={WORDS}
      isSelected={false}
      isLoaded
      onSelect={onSelect}
      // eslint-disable-next-line react/jsx-props-no-spreading -- each step changes one prop
      {...props}
    />
  );

  it('is drawn again when something about it changes', () => {
    const {rerender} = render(draw());
    expect(getRow(0)).toHaveTextContent(
      'December 20263 units1 day with drinks',
    );
    rerender(draw({totals: {...TOTALS, units: 8, drinkingDays: 2}}));
    expect(getRow(0)).toHaveTextContent(
      'December 20268 units2 days with drinks',
    );
    rerender(draw({isLoaded: false}));
    expect(getRow(0)).toHaveTextContent('December 2026');
    expect(getRow(0)).not.toBeSelected();
    rerender(draw({isSelected: true}));
    expect(getRow(0)).toBeSelected();
  });

  it('is left alone when nothing does', () => {
    const periodName = jest.spyOn(WORDS, 'periodName');
    const {rerender} = render(draw());
    expect(periodName).toHaveBeenCalled();
    periodName.mockClear();
    rerender(draw());
    expect(periodName).not.toHaveBeenCalled();
    periodName.mockRestore();
  });
});

it('gives each period its figures, and goes to the one that is pressed', () => {
  render(getList(getLedger({'2026-11-07': 7, '2026-12-12': 3})));
  expect(getRow(0)).toHaveTextContent('December 20263 units1 day with drinks');
  expect(getRow(1)).toHaveTextContent('November 20267 units1 day with drinks');
  expect(screen.queryByTestId('statistics-period-row-2')).toBeNull();

  fireEvent.press(getRow(1));
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({offset: -1}));
});

it('follows a drink that is added while it is open', () => {
  const {rerender} = render(
    getList(getLedger({'2026-11-07': 7, '2026-12-12': 3})),
  );
  rerender(
    getList(getLedger({'2026-11-07': 7, '2026-12-12': 3, '2026-12-23': 2})),
  );
  expect(getRow(0)).toHaveTextContent('December 20265 units2 days with drinks');
  expect(getRow(1)).toHaveTextContent('November 20267 units1 day with drinks');
});

it('has no figures for what is not on the device', () => {
  render(getList(getLedger({'2026-12-12': 3}), {isLoaded: false}));
  expect(getRow(0)).toHaveTextContent('December 2026');
});

it('opens at the period on screen, however far back that is', () => {
  render(getList(getLedger({'2023-01-07': 7, '2026-12-12': 3}), {offset: -30}));
  expect(getRow(30)).toBeSelected();
  expect(getRow(28)).toBeTruthy();
  expect(screen.queryByTestId('statistics-period-row-0')).toBeNull();
});
