/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The drink dial: the drink in the middle and its two neighbours.
 *
 * A swipe is a gesture on animated views, which a unit test cannot make. What
 * is pinned down here is what a tap does, and that the dial goes round at
 * both ends of the list.
 */
import React from 'react';
import {render, screen, fireEvent} from '@testing-library/react-native';
import DrinkDial from '@components/DrinkingSessionWindow/DrinkDial';
import type {DrinkKey} from '@src/types/onyx';

// A self-contained Reanimated stand-in with just what the dial uses. The
// library's own mock loads the worklets native module, which cannot start
// under jest. Animations resolve to where they end, so the card is at rest.
jest.mock('react-native-reanimated', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  const makeSharedValue = (initial: unknown) => {
    let current = initial;
    return {
      get: () => current,
      set: (next: unknown) => {
        current = next;
      },
    };
  };
  return {
    __esModule: true,
    default: {View, createAnimatedComponent: (component: unknown) => component},
    Easing: {out: (easing: unknown) => easing, cubic: (value: number) => value},
    runOnJS: (fn: unknown) => fn,
    useAnimatedStyle: (factory: () => unknown) => factory(),
    useSharedValue: makeSharedValue,
    withDelay: (_delay: number, value: unknown) => value,
    withSequence: (...values: unknown[]) => values.at(-1),
    withTiming: (toValue: unknown) => toValue,
  };
});

// The swipe is built but never fired here, so the gesture is a chain that
// goes nowhere and its detector just shows what it wraps.
jest.mock('react-native-gesture-handler', () => {
  const pan: Record<string, unknown> = {};
  for (const method of [
    'activeOffsetX',
    'failOffsetY',
    'onStart',
    'onUpdate',
    'onEnd',
  ]) {
    pan[method] = () => pan;
  }
  return {
    __esModule: true,
    Gesture: {Pan: () => pan},
    GestureDetector: ({children}: {children: React.ReactNode}) => children,
  };
});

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

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({text: '#000000', textSupporting: '#000000'}),
}));

// Localize is stubbed to the key plus its params, so an assertion can name the
// string shown without depending on the English copy.
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@components/Icon', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View />};
});

type TouchableProps = {
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  children?: React.ReactNode;
};

jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<TouchableProps>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      children,
    }: {
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      children?: React.ReactNode;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </TouchableOpacity>
    ),
  };
});

const DRINK_KEYS: DrinkKey[] = ['wine', 'beer', 'cocktail', 'other'];

function renderDial(
  selectedKey: DrinkKey,
  counts: Partial<Record<DrinkKey, number>> = {},
) {
  const onSelect = jest.fn();
  render(
    <DrinkDial
      drinkKeys={DRINK_KEYS}
      selectedKey={selectedKey}
      onSelect={onSelect}
      counts={counts}
    />,
  );
  return onSelect;
}

describe('DrinkDial', () => {
  it('shows the drink in the middle with its neighbours and a dot per type', () => {
    renderDial('beer');

    expect(screen.getByTestId('drink-dial-row-beer')).toBeTruthy();
    expect(screen.getByTestId('drink-dial-row-wine')).toBeTruthy();
    expect(screen.getByTestId('drink-dial-row-cocktail')).toBeTruthy();
    expect(screen.queryByTestId('drink-dial-row-other')).toBeNull();
    expect(screen.getAllByTestId(/^drink-dial-dot-/)).toHaveLength(4);
  });

  it('moves to a neighbour on a tap', () => {
    const onSelect = renderDial('beer');

    fireEvent.press(screen.getByTestId('drink-dial-row-cocktail'));
    expect(onSelect).toHaveBeenLastCalledWith('cocktail');
    fireEvent.press(screen.getByTestId('drink-dial-row-wine'));
    expect(onSelect).toHaveBeenLastCalledWith('wine');
  });

  it('goes round at both ends of the list', () => {
    const fromFirst = renderDial('wine');
    fireEvent.press(screen.getByTestId('drink-dial-row-other'));
    expect(fromFirst).toHaveBeenLastCalledWith('other');
    screen.unmount();

    const fromLast = renderDial('other');
    fireEvent.press(screen.getByTestId('drink-dial-row-wine'));
    expect(fromLast).toHaveBeenLastCalledWith('wine');
  });

  it('says how many of the middle drink the session holds, and nothing for none', () => {
    renderDial('beer', {beer: 3});
    expect(screen.getByTestId('drink-dial-tally-beer').props.children).toBe(
      'liveSessionScreen.countInSession:{"count":3}',
    );
    screen.unmount();

    renderDial('wine', {beer: 3});
    expect(screen.getByTestId('drink-dial-tally-wine').props.children).toBe('');
  });
});
