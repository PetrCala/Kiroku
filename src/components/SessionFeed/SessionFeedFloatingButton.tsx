import React, {useEffect, useRef} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {PressableWithFeedback} from '@components/Pressable';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

const FADE_DURATION = 200;

type SessionFeedFloatingButtonProps = {
  children: ReactNode;

  /** What a screen reader calls it */
  accessibilityLabel: string;

  /** Whether it shows. It fades, so it stays mounted while it doesn't. */
  isVisible: boolean;

  /** How far above the bottom of Home it sits */
  bottom: number;

  onPress: () => void;

  /** For the button itself, such as its padding */
  style: StyleProp<ViewStyle>;

  testID: string;
};

/**
 * A button that floats over the bottom left of Home, level with the start button
 * on the other side and never as far as it.
 */
function SessionFeedFloatingButton({
  children,
  accessibilityLabel,
  isVisible,
  bottom,
  onPress,
  style,
  testID,
}: SessionFeedFloatingButtonProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const buttonRef = useRef<View>(null);

  const opacity = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));
  useEffect(() => {
    opacity.set(withTiming(isVisible ? 1 : 0, {duration: FADE_DURATION}));
    if (!isVisible) {
      // On web it would otherwise keep the keyboard's focus while it's gone.
      buttonRef.current?.blur();
    }
  }, [isVisible, opacity]);

  return (
    <View
      style={[
        styles.sessionFeedFloatingButtonContainer,
        StyleUtils.getBottom(bottom),
        isVisible
          ? styles.sessionFeedFloatingButtonShown
          : styles.sessionFeedFloatingButtonHidden,
      ]}
      accessibilityElementsHidden={!isVisible}
      importantForAccessibility={isVisible ? 'auto' : 'no-hide-descendants'}
      aria-hidden={!isVisible}>
      <Animated.View style={[styles.flexShrink1, animatedStyle]}>
        <PressableWithFeedback
          ref={buttonRef}
          accessibilityLabel={accessibilityLabel}
          accessibilityRole={CONST.ROLE.BUTTON}
          tabIndex={isVisible ? 0 : -1}
          style={[styles.sessionFeedFloatingButton, style]}
          onPress={onPress}
          testID={testID}>
          {children}
        </PressableWithFeedback>
      </Animated.View>
    </View>
  );
}

SessionFeedFloatingButton.displayName = 'SessionFeedFloatingButton';

export default SessionFeedFloatingButton;
