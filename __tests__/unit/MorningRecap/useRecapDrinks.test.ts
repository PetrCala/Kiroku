/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/** Which chips the recap has, in which order, and what a tap on one adds. */
import {renderHook} from '@testing-library/react-native';
import {buildDrinkProfile} from '@libs/DrinkRanking';
import useRecapDrinks from '@screens/MorningRecap/useRecapDrinks';
import type {DrinksToUnits, UsualDrinks} from '@src/types/onyx';
import {buildNight, SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

const mockProfile = buildDrinkProfile({});
let mockUnits: DrinksToUnits;
let mockElsewhere: Record<string, {ml: number; abv: number}>;
let mockUsual: UsualDrinks | undefined;

jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({drinks_to_units: mockUnits}),
}));
jest.mock('@hooks/useDrinkProfile', () => ({
  __esModule: true,
  default: () => mockProfile,
}));
jest.mock('@hooks/useUsualDrinks', () => ({
  __esModule: true,
  default: () => mockUsual,
}));
jest.mock('@hooks/useServingHistory', () => ({
  __esModule: true,
  default: () => ({latestElsewhere: mockElsewhere}),
}));

beforeEach(() => {
  mockUnits = {
    small_beer: 0.5,
    beer: 1,
    wine: 1,
    weak_shot: 0,
    strong_shot: 1,
    cocktail: 1.5,
    other: 1,
  };
  mockElsewhere = {};
  mockUsual = undefined;
});

describe('useRecapDrinks', () => {
  it('starts with the last drink, and leaves out what counts as 0 units', () => {
    const {result} = renderHook(() =>
      useRecapDrinks(SAMPLE_NIGHTS.fiveDrinks.night),
    );
    expect(result.current.drinkKeys[0]).toBe('strong_shot');
    expect(result.current.drinkKeys).toHaveLength(6);
    expect(result.current.drinkKeys).not.toContain('weak_shot');
  });

  it('keeps the order it opened with', () => {
    const {result, rerender} = renderHook(
      ({night}) => useRecapDrinks(night).drinkKeys,
      {initialProps: {night: SAMPLE_NIGHTS.fiveDrinks.night}},
    );
    const first = result.current;
    rerender({
      night: buildNight({drinks: ['19:35 beer', '23:55 cocktail']}).night,
    });
    expect(result.current).toBe(first);
  });

  it('adds a drink in the size it was last had in, and says nothing of a default one', () => {
    mockElsewhere = {wine: {ml: 200, abv: 0.13}};
    const {result} = renderHook(() =>
      useRecapDrinks(SAMPLE_NIGHTS.oneBeer.night),
    );
    expect(result.current.getDrink('wine')).toEqual({
      key: 'wine',
      volume_ml: 200,
      abv: 0.13,
    });
    expect(result.current.getDrink('beer')).toEqual({key: 'beer'});
  });

  it('adds a type not had yet in the usual size', () => {
    const usual = {volume_ml: 100, abv: 0.12};
    mockElsewhere = {wine: {ml: 200, abv: 0.13}};
    mockUsual = {
      order: [],
      order_at: 0,
      servings: [
        {key: 'wine', ...usual},
        {key: 'cocktail', ...usual},
      ],
    };
    const {result} = renderHook(() =>
      useRecapDrinks(SAMPLE_NIGHTS.oneBeer.night),
    );
    expect(result.current.getDrink('cocktail')).toEqual({
      key: 'cocktail',
      ...usual,
    });
    // What they last had goes first.
    expect(result.current.getDrink('wine').volume_ml).toBe(200);
  });
});
