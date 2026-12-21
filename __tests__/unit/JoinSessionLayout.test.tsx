/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The frame of the invite screen and the join-by-code or link screen: the
 * actions stay at the bottom with the body centred above them, and offline
 * is said once, by the actions, not again below them.
 */
import React from 'react';
import {act, render, screen} from '@testing-library/react-native';
import {StyleSheet, View} from 'react-native';
import type {
  LayoutChangeEvent,
  ScrollViewProps,
  StyleProp,
  ViewStyle,
} from 'react-native';
import JoinSessionLayout from '@components/SharedSession/JoinSessionLayout';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({
    justifyContentCenter: {justifyContent: 'center'},
    borderTop: {borderTopWidth: 1},
  }),
}));

let mockWrapperProps: {shouldShowOfflineIndicator?: boolean};
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: (props: {
    children: React.ReactNode;
    shouldShowOfflineIndicator?: boolean;
  }) => {
    mockWrapperProps = props;
    return props.children;
  },
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
let mockScrollProps: ScrollViewProps;
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: (props: ScrollViewProps) => {
    mockScrollProps = props;
    return props.children;
  },
}));
let mockFooterStyle: StyleProp<ViewStyle>;
jest.mock('@components/FixedFooter', () => ({
  __esModule: true,
  default: ({
    children,
    style,
  }: {
    children: React.ReactNode;
    style?: StyleProp<ViewStyle>;
  }) => {
    mockFooterStyle = style;
    return children;
  },
}));

function renderLayout(footer?: React.ReactNode) {
  return render(
    <JoinSessionLayout
      testID="join"
      title="Join"
      onBack={jest.fn()}
      footer={footer}>
      <View testID="body" />
    </JoinSessionLayout>,
  );
}

function measure(room: number, body: number) {
  act(() => {
    mockScrollProps.onLayout?.({
      nativeEvent: {layout: {x: 0, y: 0, width: 375, height: room}},
    } as LayoutChangeEvent);
    mockScrollProps.onContentSizeChange?.(375, body);
  });
}

const bodyPlace = () =>
  StyleSheet.flatten(mockScrollProps.contentContainerStyle).justifyContent;
const footerLine = () => StyleSheet.flatten(mockFooterStyle).borderTopWidth;

describe('JoinSessionLayout', () => {
  it('centres the body above the actions, which say themselves when offline', () => {
    renderLayout(<View testID="actions" />);
    expect(screen.getByTestId('body')).toBeTruthy();
    expect(screen.getByTestId('actions')).toBeTruthy();
    expect(bodyPlace()).toBe('center');
    expect(mockWrapperProps.shouldShowOfflineIndicator).toBe(false);
  });

  it('keeps the usual screen when there is nothing to choose', () => {
    renderLayout();
    expect(bodyPlace()).toBeUndefined();
    expect(mockWrapperProps.shouldShowOfflineIndicator).toBe(true);
  });

  it('draws a line over the actions only while the body is cut off', () => {
    renderLayout(<View testID="actions" />);
    expect(footerLine()).toBeUndefined();
    measure(500, 500.5);
    expect(footerLine()).toBeUndefined();
    measure(364, 556);
    expect(footerLine()).toBe(1);
    measure(700, 700);
    expect(footerLine()).toBeUndefined();
  });
});
