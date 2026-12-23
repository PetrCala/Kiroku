/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What a screen reader says for the drink counts on the session screen. Each
 * one used to be read as "button", whichever drink it was for.
 */
import {render, screen} from '@testing-library/react-native';
import React from 'react';
import SessionDrinksInputWindow from '@components/Buttons/SessionDrinksInputWindow';
import type * as Localize from '@libs/Localize';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';

type Locale = Parameters<typeof Localize.translate>[0];

const mockLocale: {current: Locale} = {current: 'en'};

jest.mock('@userActions/DrinkingSession', () => ({__esModule: true}));
jest.mock('@hooks/useLocalize', () => {
  const {translate} = jest.requireActual<typeof Localize>('@libs/Localize');
  return {
    __esModule: true,
    default: () => ({
      translate: (...phrase: [never, never]) =>
        translate(mockLocale.current, ...phrase),
    }),
  };
});
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({appColor: '#ffcc00'}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({sessionDrinksInputContainer: () => ({})}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({drinks_to_units: {beer: 1}}),
}));
jest.mock('@hooks/useResolvedPalette', () => ({
  __esModule: true,
  default: () => ({yellow: '#ffcc00'}),
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, PressableWithoutFeedback: Pressable};
});

const session: DrinkingSession = {
  start_time: 1_000,
  end_time: 2_000,
  drinks: {1000: {beer: 2}, 2000: {beer: 1, small_beer: 1}},
};

function renderCount(drinkKey: DrinkKey, locale: Locale) {
  mockLocale.current = locale;
  render(
    <SessionDrinksInputWindow
      session={session}
      drinkKey={drinkKey}
      sessionId="session-1"
    />,
  );
}

describe('the drink counts for a screen reader', () => {
  it.each([
    [CONST.DRINKS.KEYS.BEER, 'en', 'Beer', 'Beer, 3 in this session'],
    [CONST.DRINKS.KEYS.WINE, 'en', 'Wine', 'Wine, 0 in this session'],
    [CONST.DRINKS.KEYS.BEER, 'cs_cz', 'Pivo', 'Pivo, 3 v této relaci'],
    [CONST.DRINKS.KEYS.WINE, 'cs_cz', 'Víno', 'Víno, 0 v této relaci'],
  ] as const)(
    'names %s and its count in %s',
    (drinkKey, locale, name, nameAndCount) => {
      renderCount(drinkKey, locale);

      expect(screen.getByRole('button', {name: nameAndCount})).toBeTruthy();
      // The field inside reads out its own value, so it gets the name only.
      expect(screen.getByLabelText(name)).toBeTruthy();
    },
  );
});
