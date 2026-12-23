/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The order of the older session screen's drink list: the user's usual drinks
 * first, and the fixed order for everything else.
 */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import DrinkTypesView from '@components/DrinkTypesView';
import type {DrinkingSession, DrinkKey, UsualDrinks} from '@src/types/onyx';

let mockUsualDrinks: UsualDrinks | undefined;
jest.mock('@hooks/useUsualDrinks', () => ({
  __esModule: true,
  default: () => mockUsualDrinks,
}));

jest.mock('@hooks/useAddDrinks', () => ({
  __esModule: true,
  default: () => jest.fn(),
}));

jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));

jest.mock('@userActions/DrinkingSession', () => ({updateDrinks: jest.fn()}));

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({text: '#000000'}),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));

jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));

jest.mock('@components/Button', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({testID}: {testID?: string}) => <View testID={testID} />,
  };
});

jest.mock('@components/Buttons/SessionDrinksInputWindow', () => ({
  __esModule: true,
  default: () => null,
}));

const SESSION: DrinkingSession = {id: 'a', start_time: 0, ongoing: true};
const FIXED_ORDER: DrinkKey[] = [
  'small_beer',
  'beer',
  'wine',
  'weak_shot',
  'strong_shot',
  'cocktail',
  'other',
];

function shownOrder(usualDrinks?: UsualDrinks): string[] {
  mockUsualDrinks = usualDrinks;
  render(<DrinkTypesView session={SESSION} />);
  return screen
    .getAllByTestId(/^add-drink-/)
    .map(button => String(button.props.testID).replace('add-drink-', ''));
}

describe('DrinkTypesView', () => {
  it('keeps the fixed order without a pick', () => {
    expect(shownOrder()).toEqual(FIXED_ORDER);
  });

  it('keeps the fixed order after a skip', () => {
    expect(shownOrder({order: [], order_at: 5, servings: []})).toEqual(
      FIXED_ORDER,
    );
  });

  it('lists the picked drinks first, as picked, and the rest as they were', () => {
    expect(
      shownOrder({order: ['cocktail', 'wine'], order_at: 5, servings: []}),
    ).toEqual([
      'cocktail',
      'wine',
      'small_beer',
      'beer',
      'weak_shot',
      'strong_shot',
      'other',
    ]);
  });
});
