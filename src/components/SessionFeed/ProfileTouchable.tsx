import React from 'react';
import type {ReactNode} from 'react';
import type {Insets, StyleProp, ViewStyle} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';

/**
 * For a face of 32 in a row of 48: to the row's edges, which makes it 52 by 48 to
 * a finger.
 */
const ROW_FACE_HIT_SLOP = {top: 8, bottom: 8, left: 12, right: 8};

type ProfileTouchableProps = {
  /**
   * Open the person's profile. Without it there's nothing to tap here, and a tap
   * goes to whatever it lies on
   */
  onPress: (() => void) | undefined;

  /** How far around it a tap still counts. Only on a phone */
  hitSlop?: Insets;

  wrapperStyle?: StyleProp<ViewStyle>;
  testID: string;

  /** Their face or their name */
  children: ReactNode;
};

/**
 * Somebody's face or name inside a card or a row that is a button of its own
 * (docs/session-feed.md, 8.3): a tap on it opens their profile, and a tap
 * anywhere else what the card or the row opens.
 *
 * It's for touch and the mouse alone. To a screen reader and the keyboard the
 * card stays one button, as with its photos, and the way to the profile is the
 * menu behind "..." or the top of the session's page.
 */
function ProfileTouchable({
  onPress,
  hitSlop,
  wrapperStyle,
  testID,
  children,
}: ProfileTouchableProps) {
  if (!onPress) {
    return children;
  }

  return (
    <PressableWithFeedback
      accessible={false}
      focusable={false}
      onPress={onPress}
      hitSlop={hitSlop}
      wrapperStyle={wrapperStyle}
      testID={testID}>
      {children}
    </PressableWithFeedback>
  );
}

ProfileTouchable.displayName = 'ProfileTouchable';

export default ProfileTouchable;
export {ROW_FACE_HIT_SLOP};
