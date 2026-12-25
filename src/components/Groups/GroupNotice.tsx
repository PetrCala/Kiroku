import React from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';

type GroupNoticeProps = {
  /** What there is to say */
  text: string;

  /** What can be done about it, if anything */
  action?: {text: string; onPress: () => void; testID: string};

  /** Where it stands in line with something else than the page */
  style?: StyleProp<ViewStyle>;

  testID: string;
};

/**
 * In a part of a group's page that has nothing else to show: why, and what to do
 * about it. The rest of the page stays as it is.
 */
function GroupNotice({text, action, style, testID}: GroupNoticeProps) {
  const styles = useThemeStyles();
  return (
    <View
      style={[
        styles.alignItemsStart,
        styles.gap3,
        styles.ph4,
        styles.pv2,
        style,
      ]}
      testID={testID}>
      <Text style={styles.mutedTextLabel}>{text}</Text>
      {!!action && (
        <Button
          medium
          text={action.text}
          onPress={action.onPress}
          innerStyles={styles.groupCardButton}
          testID={action.testID}
        />
      )}
    </View>
  );
}

GroupNotice.displayName = 'GroupNotice';

export default GroupNotice;
