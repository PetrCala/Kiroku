/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */

/**
 * The rows that ask what somebody usually drinks: which are picked and in what
 * order, and the serving that a picked one shows and changes. Onboarding and
 * Settings show the same rows, so what they do is pinned down once, here.
 */
import React, {useEffect, useState} from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import UsualDrinksPicker from '@components/UsualDrinksPicker';
import {getOnboardingPick} from '@libs/UsualDrinks';
import type {UsualDrinksPick} from '@libs/UsualDrinks';
import type {DrinkKey} from '@src/types/onyx';

let mockFlags: Record<string, boolean> = {};
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => mockFlags[flag] ?? false,
}));

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === 'string' && key.startsWith('Symbol') ? undefined : {},
      },
    ),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));

// Stubbed to the key plus its params, so an assertion can name the string shown
// without depending on the English copy.
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));

type PressableProps = {
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  role?: string;
  disabled?: boolean;
  children?: React.ReactNode;
  'aria-checked'?: boolean;
  'aria-expanded'?: boolean;
};

jest.mock('@components/Pressable', () => {
  const {Pressable} = require('react-native') as {
    Pressable: React.ComponentType<PressableProps>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      role,
      disabled,
      children,
      'aria-checked': isChecked,
      'aria-expanded': isExpanded,
    }: PressableProps) => (
      <Pressable
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        role={role}
        disabled={disabled}
        aria-checked={isChecked}
        aria-expanded={isExpanded}>
        {children}
      </Pressable>
    ),
  };
});

const ROW_PREFIX = 'usual-drink-';
const IN_GENERAL_ORDER = [
  'beer',
  'strong_shot',
  'wine',
  'weak_shot',
  'other',
  'cocktail',
  'small_beer',
];

/** Every pick the parent was left with, the latest last. */
const onPick = jest.fn<void, [UsualDrinksPick]>();

/** Keeps the pick the way both screens do. */
function Parent() {
  const [pick, setPick] = useState(() => getOnboardingPick(undefined));
  useEffect(() => {
    onPick(pick);
  }, [pick]);
  return (
    <UsualDrinksPicker pick={pick} onChange={setPick}>
      {null}
    </UsualDrinksPicker>
  );
}

function currentPick(): UsualDrinksPick {
  const call = onPick.mock.calls.at(-1);
  if (!call) {
    throw new Error('The picker is not on screen');
  }
  return call[0];
}

function show(flags: Record<string, boolean> = {SESSIONS_V2_SCHEMA: true}) {
  mockFlags = flags;
  render(<Parent />);
}

const row = (drinkKey: DrinkKey) =>
  screen.getByTestId(`${ROW_PREFIX}${drinkKey}`);
const tap = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const tapRow = (drinkKey: DrinkKey) => tap(`${ROW_PREFIX}${drinkKey}`);
const tapServing = (drinkKey: DrinkKey) =>
  tap(`${ROW_PREFIX}serving-${drinkKey}`);
const servingOf = (drinkKey: DrinkKey) =>
  screen.queryByTestId(`${ROW_PREFIX}serving-${drinkKey}`);

describe('picking', () => {
  it('lists every drink once, the most common first, as an empty checkbox', () => {
    show();

    const rows = screen.getAllByRole('checkbox');
    expect(
      rows.map(({props}) => String(props.testID).replace(ROW_PREFIX, '')),
    ).toEqual(IN_GENERAL_ORDER);
    rows.forEach(checkbox => expect(checkbox).not.toBeChecked());
  });

  it('keeps the order of the taps, and the rows where they are', () => {
    show();

    tapRow('wine');
    tapRow('beer');

    expect(currentPick().order).toEqual(['wine', 'beer']);
    expect(row('wine')).toBeChecked();
    expect(row('beer')).toBeChecked();
    expect(row('cocktail')).not.toBeChecked();
    expect(
      screen
        .getAllByRole('checkbox')
        .map(({props}) => String(props.testID).replace(ROW_PREFIX, '')),
    ).toEqual(IN_GENERAL_ORDER);
  });

  it('puts a drink that is picked again at the end', () => {
    show();

    tapRow('wine');
    tapRow('beer');
    tapRow('wine');
    expect(currentPick().order).toEqual(['beer']);
    expect(row('wine')).not.toBeChecked();

    tapRow('wine');
    expect(currentPick().order).toEqual(['beer', 'wine']);
  });
});

describe('the serving of a picked drink', () => {
  it('shows on picked rows only', () => {
    show();
    expect(servingOf('beer')).toBeNull();

    tapRow('beer');

    expect(servingOf('beer')).toHaveTextContent(
      'usualDrinks.serving:{"ml":500,"abv":5}',
    );
    expect(servingOf('wine')).toBeNull();
  });

  it('never shows where the session screen has no servings', () => {
    show({FIRST_RUN_SETUP: true});

    tapRow('beer');

    expect(row('beer')).toBeChecked();
    expect(servingOf('beer')).toBeNull();
  });

  it('opens the steppers of one row at a time', () => {
    show();
    tapRow('beer');
    tapRow('wine');
    expect(screen.queryByTestId('usual-drink-size-value')).toBeNull();

    tapServing('beer');
    expect(servingOf('beer')).toBeExpanded();
    expect(screen.getAllByTestId('usual-drink-size-value')).toHaveLength(1);

    tapServing('wine');
    expect(servingOf('beer')).not.toBeExpanded();
    expect(servingOf('wine')).toBeExpanded();
    expect(screen.getAllByTestId('usual-drink-size-value')).toHaveLength(1);

    tapServing('wine');
    expect(screen.queryByTestId('usual-drink-size-value')).toBeNull();
  });

  it('steps through the sizes and strengths of that drink alone', () => {
    show();
    tapRow('beer');
    tapRow('wine');
    const wineBefore = currentPick().servings.wine;
    tapServing('beer');

    tap('usual-drink-size-less');
    expect(currentPick().servings.beer).toEqual({ml: 400, abv: 0.05});
    expect(servingOf('beer')).toHaveTextContent(/"ml":400/);

    tap('usual-drink-strength-more');
    expect(currentPick().servings.beer.ml).toBe(400);
    expect(currentPick().servings.beer.abv).toBeGreaterThan(0.05);
    expect(currentPick().servings.wine).toEqual(wineBefore);
    expect(currentPick().order).toEqual(['beer', 'wine']);
  });

  it('stops at the largest size', () => {
    show();
    tapRow('beer');
    tapServing('beer');

    for (let i = 0; i < 20; i++) {
      tap('usual-drink-size-more');
    }

    const largest = currentPick().servings.beer.ml;
    expect(screen.getByTestId('usual-drink-size-more')).toBeDisabled();
    tap('usual-drink-size-more');
    expect(currentPick().servings.beer.ml).toBe(largest);
  });

  it('closes with its row, and is as it was left when picked again', () => {
    show();
    tapRow('beer');
    tapServing('beer');
    tap('usual-drink-size-less');

    tapRow('beer');
    expect(screen.queryByTestId('usual-drink-size-value')).toBeNull();

    tapRow('beer');
    expect(screen.queryByTestId('usual-drink-size-value')).toBeNull();
    expect(servingOf('beer')).toHaveTextContent(/"ml":400/);
  });
});
