/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Which write an add goes through, and what becomes of the serving it names: a
 * schema 2 session takes it, a legacy one has nowhere to put it and has to log
 * the drink all the same.
 */
import {renderHook} from '@testing-library/react-native';
import useAddDrinks from '@hooks/useAddDrinks';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import * as DS from '@userActions/DrinkingSession';

const TS = 1_700_000_000_000;

jest.mock('@userActions/DrinkingSession', () => ({
  addSessionEntry: jest.fn(() => ({entryId: 'new-entry', ts: 1})),
  updateDrinks: jest.fn(() => 2),
}));

jest.mock('@userActions/SessionLocations', () => ({
  captureForTimestamp: jest.fn(() => Promise.resolve()),
}));

const mockDrinksToUnits = {beer: 1};
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({drinks_to_units: mockDrinksToUnits}),
}));

const LEGACY: DrinkingSession = {id: 'legacy', start_time: TS, ongoing: true};
const SCHEMA_2: DrinkingSession = {
  ...LEGACY,
  id: 'v2',
  schema_version: CONST.SESSION.SCHEMA_VERSION,
};
const SERVING = {volume_ml: 300, abv: 0.05};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('useAddDrinks', () => {
  it('logs the serving on a schema 2 session', () => {
    const {result} = renderHook(() => useAddDrinks(SCHEMA_2));

    expect(result.current('beer', 1, SERVING)).toEqual({
      entryId: 'new-entry',
      ts: 1,
    });
    expect(DS.addSessionEntry).toHaveBeenCalledWith('v2', {
      drinkKey: 'beer',
      amount: 1,
      drinksToUnits: mockDrinksToUnits,
      ...SERVING,
    });
    expect(DS.updateDrinks).not.toHaveBeenCalled();
  });

  it('logs the drink on a legacy session and leaves the serving out', () => {
    const {result} = renderHook(() => useAddDrinks(LEGACY));

    expect(result.current('beer', 1, SERVING)).toEqual({ts: 2});
    expect(DS.updateDrinks).toHaveBeenCalledWith(
      'legacy',
      'beer',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      mockDrinksToUnits,
    );
    expect(DS.addSessionEntry).not.toHaveBeenCalled();
  });
});
