import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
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
  const styles = useThemeStyles();
  return (
    <View style={styles.notificationRowContent}>
      {isFromKiroku ? (
        <KirokuPhoto />
      ) : (
        <ProfileImage photoUrl={photoUrl} style={styles.avatarMedium} />
      )}
      <View style={styles.photoRowText}>
        <View style={[styles.flexRow, styles.alignItemsBaseline, styles.gap2]}>
          <Text style={[styles.headerText, styles.flex1]} numberOfLines={1}>
            {name}
          </Text>
          {!!time && (
            <Text
              style={[styles.mutedTextLabel, styles.textIconColor]}
              numberOfLines={1}>
              {time}
            </Text>
          )}
        </View>
        <Text
          style={[styles.mutedTextLabel, isEarlier && styles.textIconColor]}
          numberOfLines={2}>
          {text}
        </Text>
      </View>
    </View>
  );
}

NotificationRowContent.displayName = 'NotificationRowContent';

export default NotificationRowContent;
