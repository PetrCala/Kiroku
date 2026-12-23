import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import NotificationRowContent from './NotificationRowContent';

type NotificationRowProps = {
  /** The person's photo. Without one they get the usual silhouette. */
  photoUrl?: string;

  /** The row comes from the app itself and shows its picture instead */
  isFromKiroku: boolean;

  name: string;
  time: string;
  text: string;

  /** Under "Earlier", not under "New" */
  isEarlier: boolean;

  /** Opens what the row is about. Without it the row can't be pressed. */
  onPress?: () => void;

  testID: string;
};

/** A row that only tells you something: who, when, what. */
function NotificationRow({
  photoUrl,
  isFromKiroku,
  name,
  time,
  text,
  isEarlier,
  onPress,
  testID,
}: NotificationRowProps) {
  const styles = useThemeStyles();
  const accessibilityLabel = [name, text, time].join(', ');
  const content = (
    <NotificationRowContent
      photoUrl={photoUrl}
      isFromKiroku={isFromKiroku}
      name={name}
      time={time}
      text={text}
      isEarlier={isEarlier}
    />
  );

  if (!onPress) {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        style={[styles.flexRow, styles.pr4]}
        testID={testID}>
        {content}
      </View>
    );
  }
  return (
    <PressableWithFeedback
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={onPress}
      style={[styles.flexRow, styles.pr4]}
      testID={testID}>
      {content}
    </PressableWithFeedback>
  );
}

NotificationRow.displayName = 'NotificationRow';

export default NotificationRow;
