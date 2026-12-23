import React from 'react';
import {StyleSheet, View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import KirokuPhoto from './KirokuPhoto';

// The Friends tab's row (`UserOverview`): a 52 pt photo in a 72 pt row, the
// same name and second line. `minHeight`, because the second line may take two.
const localStyles = StyleSheet.create({
  content: {
    flex: 1,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingVertical: 8,
    gap: 14,
  },
  text: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
});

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
  return (
    <View style={localStyles.content}>
      {isFromKiroku ? (
        <KirokuPhoto />
      ) : (
        <ProfileImage photoUrl={photoUrl} style={styles.avatarMedium} />
      )}
      <View style={localStyles.text}>
        <View style={localStyles.nameLine}>
          <Text style={[styles.headerText, styles.flex1]} numberOfLines={1}>
            {name}
          </Text>
          {!!time && (
            <Text
              style={[
                styles.textLabelSupporting,
                {color: theme.icon, lineHeight: variables.lineHeightLarge},
              ]}
              numberOfLines={1}>
              {time}
            </Text>
          )}
        </View>
        <Text
          style={[
            styles.textLabelSupporting,
            {lineHeight: variables.lineHeightLarge},
            isEarlier && {color: theme.icon},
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
