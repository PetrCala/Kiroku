import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import KirokuPhoto from './KirokuPhoto';

type NotificationRowContentProps = {
  /** The person's photo. Without one they get the usual silhouette. */
  photoUrl?: string;

  /** The row comes from the app itself and shows its picture instead */
  isFromKiroku?: boolean;

  name: string;

  /** When it came, for a row that shows it */
  time?: string;

  /** The second line */
  text: string;

  /** Seen before, so the second line steps back */
  isEarlier?: boolean;
};

/** The photo, the name, the time and the second line of a notification. */
function NotificationRowContent({
  photoUrl,
  isFromKiroku = false,
  name,
  time,
  text,
  isEarlier = false,
}: NotificationRowContentProps) {
  const theme = useTheme();
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const lineHeightStyle = StyleUtils.getLineHeightStyle(
    variables.lineHeightLarge,
  );
  return (
    <View style={styles.notificationRowContent}>
      {isFromKiroku ? (
        <KirokuPhoto />
      ) : (
        <ProfileImage photoUrl={photoUrl} style={styles.avatarMedium} />
      )}
      <View style={styles.notificationRowContentText}>
        <View style={[styles.flexRow, styles.alignItemsBaseline, styles.gap2]}>
          <Text style={[styles.headerText, styles.flex1]} numberOfLines={1}>
            {name}
          </Text>
          {!!time && (
            <Text
              style={[
                styles.textLabelSupporting,
                StyleUtils.getColorStyle(theme.icon),
                lineHeightStyle,
              ]}
              numberOfLines={1}>
              {time}
            </Text>
          )}
        </View>
        <Text
          style={[
            styles.textLabelSupporting,
            lineHeightStyle,
            isEarlier && StyleUtils.getColorStyle(theme.icon),
          ]}
          numberOfLines={2}>
          {text}
        </Text>
      </View>
    </View>
  );
}

NotificationRowContent.displayName = 'NotificationRowContent';

export default NotificationRowContent;
