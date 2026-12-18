/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The start button's Liquid Glass branch (iOS 26 and later). The web build
 * only ever draws the other branch, so this is the one place the glass tree is
 * rendered short of a phone build.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {ViewStyle} from 'react-native';
import {fireEvent, render, screen, within} from '@testing-library/react-native';
import {Path} from 'react-native-svg';
import type {ReactTestInstance} from 'react-test-renderer';
import FloatingActionButton from '@components/FloatingActionButton';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import variables from '@styles/variables';
import CONST from '@src/CONST';

// The Reanimated mock loads Worklets, whose native side doesn't exist here.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, PressableWithoutFeedback: Pressable};
});
jest.mock('expo-glass-effect', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    isLiquidGlassAvailable: () => true,
    GlassView: ({
      style,
      children,
    }: {
      style: unknown;
      children?: React.ReactNode;
    }) => (
      <View testID="glass" style={style}>
        {children}
      </View>
    ),
  };
});

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
// The dark theme: the one where the ink on the yellow and the text differ.
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
);
const styles = createStyles(theme);

const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;

const LABEL = 'Start a session';
const DOT = 'floating-action-button-live-dot';
const onPress = jest.fn();

function button(isLive = false) {
  return (
    <FloatingActionButton
      accessibilityLabel={LABEL}
      role={CONST.ROLE.BUTTON}
      isActive={false}
      isLive={isLive}
      onPress={onPress}
    />
  );
}

const glass = () => screen.getByTestId('glass');
const styleOf = (view: ReactTestInstance) =>
  StyleSheet.flatten(view.props.style as ViewStyle);

beforeEach(() => {
  jest.clearAllMocks();
  mockOf('@hooks/useTheme').mockReturnValue(theme);
  mockOf('@hooks/useThemeStyles').mockReturnValue(styles);
});

describe('FloatingActionButton on Liquid Glass', () => {
  it('is a 56 circle', () => {
    render(button());

    expect(styleOf(glass())).toMatchObject({
      width: variables.floatingActionButtonSize,
      height: variables.floatingActionButtonSize,
      borderRadius: variables.floatingActionButtonSize / 2,
    });
    expect(variables.floatingActionButtonSize).toBe(56);
  });

  it('lays a solid yellow under everything else in the glass', () => {
    render(button());

    const [fill] = glass().children as ReactTestInstance[];
    expect(styleOf(fill)).toMatchObject({
      backgroundColor: theme.appColor,
      position: 'absolute',
    });
  });

  it('draws the plus in the ink for yellow, and the one for the open circle in the text color', () => {
    render(button());

    const fills = screen
      .UNSAFE_getAllByType(Path)
      .map(path => path.props.fill as string);
    expect(fills).toEqual([theme.textOnBrand, theme.text]);
    // Or the second one would prove nothing.
    expect(theme.textOnBrand).not.toBe(theme.text);
  });

  it('carries the dot only while a session is live', () => {
    const {rerender} = render(button());
    expect(screen.queryByTestId(DOT)).toBeNull();

    rerender(button(true));
    expect(screen.getByTestId(DOT)).toBeTruthy();
    // Outside the glass, which clips what's in it to the circle.
    expect(within(glass()).queryByTestId(DOT)).toBeNull();
  });

  it('answers a press', () => {
    render(button());
    fireEvent.press(screen.getByLabelText(LABEL));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
