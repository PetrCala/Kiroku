/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The parts that the screens of groups share. */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps, ComponentType} from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import GroupTile from '@components/Groups/GroupTile';
import FriendPickerRow from '@components/Social/FriendPickerRow';
import StackedAvatars from '@components/StackedAvatars';

// The real one needs the native modules of haptics and animations.
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{Pressable: ComponentType}>(
    'react-native',
  );
  return {__esModule: true, PressableWithFeedback: Pressable};
});
// Pictures reach the image module, which needs the native side too.
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/ProfileImage', () => {
  const {View} = jest.requireActual<{View: ComponentType<{testID: string}>}>(
    'react-native',
  );
  return {__esModule: true, default: () => <View testID="photo" />};
});

describe('GroupTile', () => {
  const HIDDEN = {includeHiddenElements: true};

  it('shows the picture, at half the width of the tile', () => {
    render(<GroupTile icon="fox" name="Pivaři" size={72} />);
    expect(screen.getByText('🦊', HIDDEN)).toBeTruthy();
    expect(
      StyleSheet.flatten(screen.getByTestId('group-tile', HIDDEN).props.style),
    ).toMatchObject({width: 72, height: 72});
  });

  it('shows the first letter for a picture this app does not know', () => {
    render(<GroupTile icon="narwhal" name="čtvrteční pivo" size={28} />);
    expect(screen.getByText('Č', HIDDEN)).toBeTruthy();
  });

  it('is skipped by screen readers', () => {
    render(<GroupTile icon="fox" name="Pivaři" size={52} />);
    expect(screen.queryByTestId('group-tile')).toBeNull();
  });
});

describe('StackedAvatars', () => {
  it('has the first person on top and tucks the others under', () => {
    const {toJSON} = render(
      <StackedAvatars
        avatars={[
          {id: 'a', photoUrl: undefined},
          {id: 'b', photoUrl: undefined},
          {id: 'c', photoUrl: undefined},
        ]}
        size={24}
        overlap={8}
        ringColor="white"
      />,
    );
    expect(screen.getAllByTestId('photo')).toHaveLength(3);
    const stack = toJSON();
    const discs =
      stack && !Array.isArray(stack)
        ? (stack.children ?? []).map(child =>
            typeof child === 'string'
              ? {}
              : StyleSheet.flatten(child.props.style as StyleProp<ViewStyle>),
          )
        : [];
    expect(discs).toMatchObject([
      {marginLeft: 0, zIndex: 3},
      {marginLeft: -8, zIndex: 2},
      {marginLeft: -8, zIndex: 1},
    ]);
  });
});

describe('FriendPickerRow', () => {
  const onToggle = jest.fn();
  type RowProps = ComponentProps<typeof FriendPickerRow>;
  const renderRow = ({
    statusText,
    isSelected = false,
    isAtLimit,
  }: Partial<RowProps> = {}) =>
    render(
      <FriendPickerRow
        userID="kuba"
        profile={{display_name: 'Kuba', photo_url: ''}}
        isSelected={isSelected}
        isAtLimit={isAtLimit}
        statusText={statusText}
        selectLabel="Invite Kuba"
        onToggle={onToggle}
        testIDPrefix="group-invite-friend"
      />,
    );
  const row = () => screen.getByTestId('group-invite-friend-kuba');

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // What a browser gets of this is checked in e2e/web/tests/groups.spec.ts.
  it('says whether it is ticked', () => {
    renderRow();
    expect(row()).not.toBeChecked();
    screen.unmount();
    renderRow({isSelected: true});
    expect(row()).toBeChecked();
  });

  it('is picked with a tap', () => {
    renderRow();
    expect(row().props.accessibilityLabel).toBe('Invite Kuba');
    fireEvent.press(row());
    expect(onToggle).toHaveBeenCalledWith('kuba');
  });

  it('says where a friend stands who cannot be picked', () => {
    renderRow({statusText: 'Already in'});
    expect(row().props.accessibilityLabel).toBe('Kuba, Already in');
    expect(
      screen.getByTestId('group-invite-friend-status-kuba'),
    ).toHaveTextContent('Already in');
    fireEvent.press(row());
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('can be taken back but not added when there is no room', () => {
    renderRow({isAtLimit: true});
    fireEvent.press(row());
    expect(onToggle).not.toHaveBeenCalled();
    screen.unmount();
    renderRow({isAtLimit: true, isSelected: true});
    fireEvent.press(row());
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
