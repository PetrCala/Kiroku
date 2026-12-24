/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */

/**
 * The last step of onboarding: whatever is answered, a skip included, is saved
 * once, ends onboarding and leaves, and none of it waits for the server.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import type {UsualDrinksPick} from '@libs/UsualDrinks';
import OnboardingUsualDrinksScreen from '@screens/Onboarding/UsualDrinksScreen';
import * as Onboarding from '@userActions/Onboarding';
import * as Preferences from '@userActions/Preferences';
import SCREENS from '@src/SCREENS';
import type {UsualDrinks} from '@src/types/onyx';

jest.mock('@userActions/Onboarding', () => ({
  completeOnboarding: jest.fn(),
  navigateAfterOnboarding: jest.fn(),
}));
jest.mock('@userActions/Preferences', () => ({saveUsualDrinks: jest.fn()}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {warn: jest.fn(), info: jest.fn(), alert: jest.fn()},
}));
jest.mock('@libs/DeviceLocale', () => ({getDeviceCountryCode: () => 'CZ'}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));

let mockHasServings = true;
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => flag !== 'SESSIONS_V2_SCHEMA' || mockHasServings,
}));
let mockUsualDrinks: UsualDrinks | undefined;
jest.mock('@hooks/useUsualDrinks', () => ({
  __esModule: true,
  default: () => mockUsualDrinks,
}));

const mockLayoutProps: {current: {screen?: string}} = {current: {}};
jest.mock('@components/OnboardingScreenLayout', () => ({
  __esModule: true,
  default: ({
    children,
    ...props
  }: {
    children: React.ReactNode;
    screen: string;
  }) => {
    mockLayoutProps.current = props;
    return children;
  },
}));
jest.mock('@components/SafeAreaConsumer', () => ({
  __esModule: true,
  default: ({
    children,
  }: {
    children: (insets: {
      safeAreaPaddingBottomStyle: Record<string, never>;
    }) => React.ReactNode;
  }) => children({safeAreaPaddingBottomStyle: {}}),
}));
jest.mock('@components/Button', () => {
  const {Pressable, Text} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      testID,
    }: {
      text: string;
      onPress: () => void;
      testID: string;
    }) => (
      <Pressable accessibilityRole="button" onPress={onPress} testID={testID}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});

// The rows have their own test; this only needs their answer.
const mockPicker: {
  current: {
    pick: UsualDrinksPick;
    onChange: (pick: UsualDrinksPick) => void;
  } | null;
} = {current: null};
jest.mock('@components/UsualDrinksPicker', () => ({
  __esModule: true,
  default: (props: NonNullable<typeof mockPicker.current>) => {
    mockPicker.current = props;
    return null;
  },
}));

const mockedSave = jest.mocked(Preferences.saveUsualDrinks);
const mockedComplete = jest.mocked(Onboarding.completeOnboarding);
const mockedLeave = jest.mocked(Onboarding.navigateAfterOnboarding);

function show() {
  render(<OnboardingUsualDrinksScreen />);
}

function answer(change: Partial<UsualDrinksPick>) {
  act(() => {
    if (mockPicker.current) {
      mockPicker.current.onChange({...mockPicker.current.pick, ...change});
    }
  });
}

const pressFinish = () =>
  fireEvent.press(screen.getByTestId('usual-drinks-finish'));

/** Let the promise chain run out. */
async function settle() {
  await act(async () => {
    await new Promise(resolve => {
      setImmediate(resolve);
    });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockHasServings = true;
  mockUsualDrinks = undefined;
  mockedSave.mockResolvedValue(undefined);
  mockedComplete.mockResolvedValue(undefined);
});

describe('the button', () => {
  it('is one button that skips until something is picked', () => {
    show();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByText('common.skip')).toBeTruthy();

    answer({order: ['wine']});
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByText('common.continue')).toBeTruthy();

    answer({order: []});
    expect(screen.getByText('common.skip')).toBeTruthy();
  });

  it('saves the drinks in the order picked, with the servings that differ', async () => {
    show();
    answer({order: ['wine', 'beer']});

    pressFinish();
    await settle();

    expect(mockedSave).toHaveBeenCalledTimes(1);
    expect(mockedSave).toHaveBeenCalledWith({
      order: ['wine', 'beer'],
      order_at: expect.any(Number) as number,
      // The Czech pour. Beer is at the app's own default, so it isn't stored.
      servings: [{key: 'wine', volume_ml: 200, abv: 0.12}],
    });
  });

  it('saves none of the servings while the picker shows none', async () => {
    mockHasServings = false;
    mockUsualDrinks = {
      order: [],
      order_at: 0,
      servings: [{key: 'beer', volume_ml: 300, abv: 0.05}],
    };
    show();
    answer({order: ['wine', 'beer']});

    pressFinish();
    await settle();

    expect(mockedSave).toHaveBeenCalledWith({
      order: ['wine', 'beer'],
      order_at: expect.any(Number) as number,
      servings: mockUsualDrinks.servings,
    });
  });

  it('saves a skip as an answer, with nothing in it', async () => {
    show();

    pressFinish();
    await settle();

    expect(mockedSave).toHaveBeenCalledWith({
      order: [],
      order_at: expect.any(Number) as number,
      servings: [],
    });
    expect(mockedSave.mock.calls.at(0)?.[0].order_at).toBeGreaterThan(0);
    expect(mockedComplete).toHaveBeenCalledTimes(1);
    expect(mockedLeave).toHaveBeenCalledTimes(1);
  });

  it('saves first, then completes onboarding, then leaves', async () => {
    const calls: string[] = [];
    mockedSave.mockImplementation(async () => {
      calls.push('save');
    });
    mockedComplete.mockImplementation(async () => {
      calls.push('complete');
    });
    mockedLeave.mockImplementation(() => {
      calls.push('leave');
    });
    show();

    pressFinish();
    await settle();

    expect(calls).toEqual(['save', 'complete', 'leave']);
  });

  it('does it all once for a double tap', async () => {
    show();
    answer({order: ['beer']});

    pressFinish();
    pressFinish();
    await settle();
    pressFinish();
    await settle();

    expect(mockedSave).toHaveBeenCalledTimes(1);
    expect(mockedComplete).toHaveBeenCalledTimes(1);
    expect(mockedLeave).toHaveBeenCalledTimes(1);
  });

  it('can be pressed again when saving on the device failed', async () => {
    mockedSave.mockRejectedValueOnce(new Error('disk'));
    show();

    pressFinish();
    await settle();
    expect(mockedLeave).not.toHaveBeenCalled();

    pressFinish();
    await settle();
    expect(mockedLeave).toHaveBeenCalledTimes(1);
  });
});

it('is the last step of the flow', () => {
  show();
  expect(mockLayoutProps.current.screen).toBe(SCREENS.ONBOARDING.USUAL_DRINKS);
});
