/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable react/no-unused-prop-types -- one props type for all the stand-ins */
import React from 'react';

/**
 * Stand-ins for the parts of the UI that nearby friends draws with, shared by
 * its component tests. Each test file registers them itself, since `jest.mock`
 * only works from the file that needs it.
 */

type MockProps = {
  numberOfLines?: number;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  testID?: string;
  text?: string;
  title?: string;
  body?: string;
  onPress?: () => void;
  onHide?: () => void;
  disabled?: boolean;
  isDisabled?: boolean;
  isLoading?: boolean;
  isOn?: boolean;
  onToggle?: (isOn: boolean) => void;
  accessibilityLabel?: string;
};

const {Text, View} = jest.requireActual<{
  Text: React.ComponentType<Record<string, unknown>>;
  View: React.ComponentType<Record<string, unknown>>;
}>('react-native');

function MockPressable({
  testID,
  text,
  children,
  onPress,
  disabled,
  isDisabled,
  accessibilityLabel,
}: MockProps) {
  const isOff = !!disabled || !!isDisabled;
  // A pressable holds other views, which a text can't.
  const Host = text === undefined ? View : Text;
  return (
    <Host
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{disabled: isOff}}
      onPress={isOff ? undefined : onPress}
      // What the library asks before it lets a press through.
      onStartShouldSetResponder={() => !isOff}>
      {text ?? children}
    </Host>
  );
}

function MockText({children, testID, numberOfLines}: MockProps) {
  return (
    <Text testID={testID} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

function MockSwitch({isOn, onToggle, disabled, accessibilityLabel}: MockProps) {
  return (
    <Text
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{checked: isOn, disabled}}
      onStartShouldSetResponder={() => !disabled}
      onPress={disabled ? undefined : () => onToggle?.(!isOn)}>
      {isOn ? 'on' : 'off'}
    </Text>
  );
}

/** Shows whatever it's given, in reading order. */
function MockFrame({title, children, footer, testID}: MockProps) {
  return (
    <View testID={testID}>
      {title ? <Text>{title}</Text> : null}
      {children}
      {footer}
    </View>
  );
}

function MockBanner({title, body, onPress, testID}: MockProps) {
  return (
    <Text testID={testID} onPress={onPress}>
      {`${title} / ${body}`}
    </Text>
  );
}

const asModule = (component: unknown) => ({
  __esModule: true,
  default: component,
});

const nearbyMocks = {
  pressable: () => ({PressableWithFeedback: MockPressable}),
  button: () => asModule(MockPressable),
  text: () => asModule(MockText),
  switch: () => asModule(MockSwitch),
  frame: () => asModule(MockFrame),
  banner: () => asModule(MockBanner),
  nothing: () => asModule(() => null),
  localize: () =>
    asModule(() => ({
      translate: (key: string, params?: Record<string, unknown>) =>
        params ? `${key}:${JSON.stringify(params)}` : key,
      preferredLocale: 'en',
    })),
  styles: () =>
    asModule(
      () =>
        new Proxy<Record<string | symbol, unknown>>(
          // The styles here that are worked out from what they're given.
          {
            foregroundBannerContainer: (top: number) => ({top}),
            stackedAvatarRing: () => ({}),
          },
          {get: (styles, name) => styles[name] ?? {}},
        ),
    ),
  theme: () => asModule(() => ({})),
};

export default nearbyMocks;
