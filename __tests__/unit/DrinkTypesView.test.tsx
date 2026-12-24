/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The order of the older session screen's drink list: the user's usual drinks
 * first, and the fixed order for everything else.
 */
import React from 'react';
import {act, render, screen} from '@testing-library/react-native';
import DrinkTypesView from '@components/DrinkTypesView';
import useAppFocusEvent from '@hooks/useAppFocusEvent';
import type {DrinkingSession, DrinkKey, UsualDrinks} from '@src/types/onyx';

let mockUsualDrinks: UsualDrinks | undefined;
jest.mock('@hooks/useUsualDrinks', () => ({
  __esModule: true,
  default: () => mockUsualDrinks,
}));

jest.mock('@react-navigation/native', () => {
  const {useEffect} = require('react') as {
    useEffect: (effect: () => void, deps: unknown[]) => void;
  };
  return {
    __esModule: true,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: jest.fn(),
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
  return rows();
}

/** The same list once the stored pick is another one. */
function orderAfter(usualDrinks: UsualDrinks): string[] {
  mockUsualDrinks = usualDrinks;
  screen.rerender(<DrinkTypesView session={{...SESSION}} />);
  return rows();
}

function rows(): string[] {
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

  it('takes up a pick that loads after it', () => {
    expect(shownOrder()).toEqual(FIXED_ORDER);
    expect(orderAfter({order: ['wine'], order_at: 5, servings: []}).at(0)).toBe(
      'wine',
    );
  });

  it('takes up a pick changed on another device only when the app comes back', () => {
    const before = shownOrder({order: ['wine'], order_at: 5, servings: []});

    expect(orderAfter({order: ['other'], order_at: 6, servings: []})).toEqual(
      before,
    );

    act(() => jest.mocked(useAppFocusEvent).mock.calls.at(-1)?.[0]());
    expect(rows().at(0)).toBe('other');
  });
});
