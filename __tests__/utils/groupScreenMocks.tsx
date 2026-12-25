/* eslint-disable @typescript-eslint/naming-convention -- these are modules, and `__esModule` is Node's */
import React from 'react';
import type {ReactNode} from 'react';
// eslint-disable-next-line no-restricted-imports -- the wrappers are what is mocked here
import {Pressable, Text, TextInput, View} from 'react-native';
import type {GroupState} from '@hooks/useGroup';
import {getGroupPermissions, getGroupRole} from '@libs/GroupUtils';
import type {Group} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import translateEn from './translateEn';

/**
 * Stand-ins for the components around a group's screen, for `jest.mock`. The mocks
 * run before any `const` of a test file is set, so take them with a function:
 *
 *   function mockPart(name: keyof Mocks) {
 *     return jest.requireActual<Mocks>('../../utils/groupScreenMocks')[name];
 *   }
 *   jest.mock('@components/Button', () => mockPart('button'));
 *
 * They draw what a test looks for (texts, test ids, what's disabled) without the
 * native modules the real ones load.
 */

type ButtonProps = {
  text?: string;
  testID?: string;
  accessibilityLabel?: string;
  isDisabled?: boolean;
  isLoading?: boolean;
  onPress?: () => void;
};
const button = {
  __esModule: true,
  default: ({
    text,
    testID,
    accessibilityLabel,
    isDisabled,
    isLoading,
    onPress,
  }: ButtonProps) => (
    <Pressable
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{disabled: isDisabled, busy: isLoading}}
      disabled={!!isDisabled || !!isLoading}
      onPress={onPress}>
      <Text>{text}</Text>
    </Pressable>
  ),
};

const pressable = {__esModule: true, PressableWithFeedback: Pressable};
const nothing = {__esModule: true, default: () => null};

type FrameProps = {testID?: string; children?: ReactNode};
/** A frame around something, with its test id. */
const frame = {
  __esModule: true,
  default: ({testID, children}: FrameProps) => (
    <View testID={testID}>{children}</View>
  ),
};

type HeaderProps = {
  title: string;
  subtitle?: string;
  onBackButtonPress?: () => void;
};
const header = {
  __esModule: true,
  default: ({title, subtitle, onBackButtonPress}: HeaderProps) => (
    <Pressable
      accessibilityRole="button"
      testID="header-back"
      onPress={onBackButtonPress}>
      <Text testID="header-title">{title}</Text>
      {!!subtitle && <Text testID="header-subtitle">{subtitle}</Text>}
    </Pressable>
  ),
};

type InputProps = {
  testID?: string;
  label?: string;
  value?: string;
  errorText?: string;
  onChangeText?: (text: string) => void;
};
const textInput = {
  __esModule: true,
  default: ({testID, label, value, errorText, onChangeText}: InputProps) => (
    <View>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
      />
      {!!errorText && <Text testID={`${testID}-error`}>{errorText}</Text>}
    </View>
  ),
};

type ConfirmProps = {
  isVisible: boolean;
  title: string;
  prompt?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel?: () => void;
};
/** A question, there only while it's asked. */
const confirmModal = {
  __esModule: true,
  default: ({
    isVisible,
    title,
    prompt,
    confirmText,
    cancelText,
    onConfirm,
    onCancel,
  }: ConfirmProps) =>
    isVisible ? (
      <View testID="confirm">
        <Text testID="confirm-title">{title}</Text>
        <Text testID="confirm-prompt">{prompt}</Text>
        <Pressable
          accessibilityRole="button"
          testID="confirm-yes"
          onPress={onConfirm}>
          <Text>{confirmText}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="confirm-no"
          onPress={onCancel}>
          <Text>{cancelText}</Text>
        </Pressable>
      </View>
    ) : null,
};

type MenuProps = {
  isVisible: boolean;
  headerText?: string;
  menuItems: Array<{text: string; onSelected?: () => void}>;
  onItemSelected?: () => void;
};
/** A menu, there only while it's open. */
const popoverMenu = {
  __esModule: true,
  default: ({isVisible, headerText, menuItems, onItemSelected}: MenuProps) =>
    isVisible ? (
      <View testID="menu">
        <Text testID="menu-title">{headerText}</Text>
        {menuItems.map(({text, onSelected}) => (
          <Pressable
            key={text}
            accessibilityRole="menuitem"
            accessibilityLabel={text}
            onPress={() => {
              onItemSelected?.();
              onSelected?.();
            }}
          />
        ))}
      </View>
    ) : null,
};

type SwitchProps = {
  accessibilityLabel: string;
  isOn: boolean;
  disabled?: boolean;
  onToggle: (isOn: boolean) => void;
};
const switchModule = {
  __esModule: true,
  default: ({accessibilityLabel, isOn, disabled, onToggle}: SwitchProps) => (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{checked: isOn, disabled}}
      disabled={disabled}
      onPress={() => onToggle(!isOn)}
    />
  ),
};

/** `useLocalize` in English, with the real texts. */
const localize = {
  __esModule: true,
  default: () => ({translate: translateEn, preferredLocale: 'en'}),
};

const notFound = {
  __esModule: true,
  default: () => <View testID="not-found" />,
};

/**
 * What `useGroup` says when `userID` is looking at a group. Without one it's
 * still loading.
 */
function buildGroupState(
  group: Group | undefined,
  userID: UserID,
  overrides: Partial<GroupState> = {},
): GroupState {
  return {
    status: group ? 'ready' : 'loading',
    group,
    listItem: undefined,
    userID,
    role: getGroupRole(group, userID),
    permissions: getGroupPermissions(group, userID),
    errorKind: undefined,
    isOffline: false,
    refresh: () => Promise.resolve(),
    ...overrides,
  };
}

type GroupScreenMocks = {
  button: typeof button;
  confirmModal: typeof confirmModal;
  frame: typeof frame;
  header: typeof header;
  localize: typeof localize;
  notFound: typeof notFound;
  nothing: typeof nothing;
  popoverMenu: typeof popoverMenu;
  pressable: typeof pressable;
  switchModule: typeof switchModule;
  textInput: typeof textInput;
};

export {
  buildGroupState,
  button,
  confirmModal,
  frame,
  header,
  localize,
  notFound,
  nothing,
  popoverMenu,
  pressable,
  switchModule,
  textInput,
};
export type {GroupScreenMocks};
