import React from 'react';
import {ActivityIndicator} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type GroupQuietLinkProps = {
  text: string;

  /** What it does, when the text alone doesn't say it to a screen reader */
  accessibilityLabel?: string;
  onPress: () => void;
  isDisabled?: boolean;

  /** Whether the server is being asked */
  isBusy?: boolean;
  testID: string;
};

/**
 * Something that can be done on a group's screen and that nobody is pushed to:
 * a quiet line in the middle, without a frame.
 */
function GroupQuietLink({
  text,
  accessibilityLabel = text,
  onPress,
  isDisabled = false,
  isBusy = false,
  testID,
}: GroupQuietLinkProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  return (
    <PressableWithFeedback
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={CONST.ROLE.BUTTON}
      accessibilityState={{busy: isBusy}}
      disabled={isDisabled || isBusy}
      disabledStyle={styles.opacitySemiTransparent}
      onPress={onPress}
      style={styles.groupQuietLink}
      testID={testID}>
      {isBusy ? (
        <ActivityIndicator size="small" color={theme.spinner} />
      ) : (
        <Text
          style={[
            styles.textLabel,
            styles.textStrong,
            styles.textIconColor,
            styles.textAlignCenter,
          ]}>
          {text}
        </Text>
      )}
    </PressableWithFeedback>
  );
}

GroupQuietLink.displayName = 'GroupQuietLink';

export default GroupQuietLink;
